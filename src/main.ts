import * as THREE from 'three';
import { SoundEngine } from './audio/SoundEngine';
import { parseCommand } from './game/CommandParser';
import { GAME_MODE_RULES, GameMode, resolveGameModeAlias } from './game/GameMode';
import { SurvivalSnapshot, SurvivalState } from './game/SurvivalState';
import { RaycastHit, raycastVoxels } from './physics/Raycast';
import { FIXED_DT, VoxelPhysics } from './physics/VoxelPhysics';
import { Controls } from './player/Controls';
import { Player } from './player/Player';
import { ParticleSystem } from './rendering/ParticleSystem';
import { BASE_FOV, Renderer, SPRINT_FOV } from './rendering/Renderer';
import { createTextureAtlas } from './rendering/TextureAtlas';
import { ChatOverlay } from './ui/ChatOverlay';
import { HUD } from './ui/HUD';
import { VitalsHUD } from './ui/VitalsHUD';
import { BlockId, getBlockDef } from './world/BlockRegistry';
import { CHUNK_HEIGHT } from './world/Chunk';
import { SEA_LEVEL } from './world/TerrainGenerator';
import { World } from './world/World';

const REACH_DISTANCE = 5.0;
const WORLD_SEED = 2025;
const PLAYER_STORAGE_KEY = `voxelcraft_player_${WORLD_SEED}`;

interface SavedPlayerState {
  gameMode: GameMode;
  spectatorSpeed: number;
  survival: SurvivalSnapshot;
}

function loadPlayerState(): Partial<SavedPlayerState> | null {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlayerState>;
    const validMode = typeof parsed.gameMode === 'string'
      ? resolveGameModeAlias(parsed.gameMode)
      : null;
    return {
      gameMode: validMode ?? undefined,
      spectatorSpeed:
        typeof parsed.spectatorSpeed === 'number' && Number.isFinite(parsed.spectatorSpeed)
          ? Math.max(Player.MIN_SPECTATOR_SPEED, Math.min(Player.MAX_SPECTATOR_SPEED, parsed.spectatorSpeed))
          : undefined,
      survival: parsed.survival && typeof parsed.survival === 'object' ? parsed.survival : undefined,
    };
  } catch {
    return null;
  }
}

function savePlayerState(player: Player, survival: SurvivalState): void {
  try {
    const payload: SavedPlayerState = {
      gameMode: player.gameMode,
      spectatorSpeed: player.spectatorSpeed,
      survival: survival.getSnapshot(),
    };
    localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}

function createCrackTextures(): THREE.CanvasTexture[] {
  const textures: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 10; stage++) {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 16, 16);

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 1;
    const lines = stage + 2;
    for (let i = 0; i < lines; i++) {
      const angle = (i * 2.39996 + stage * 0.4) % (Math.PI * 2);
      const len = 2 + (stage / 9) * 7.5;
      ctx.beginPath();
      ctx.moveTo(8, 8);
      ctx.lineTo(8 + Math.cos(angle) * len, 8 + Math.sin(angle) * len);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    textures.push(tex);
  }
  return textures;
}

function main(): void {
  const container = document.getElementById('app');
  if (!container) {
    throw new Error('Missing #app container element.');
  }
  document.getElementById('hint')?.remove();

  const renderer = new Renderer(container);
  const { canvas: atlasCanvas, texture: atlasTexture } = createTextureAtlas();
  const world = new World(renderer.scene, atlasTexture, WORLD_SEED);
  const hud = new HUD(atlasCanvas);
  const particles = new ParticleSystem(renderer.scene);
  const sound = new SoundEngine();
  const survival = new SurvivalState();

  const spawnX = 8.5;
  const spawnZ = 8.5;
  world.prewarm(spawnX, spawnZ, 2);
  const getSafeSpawnY = () => Math.max(SEA_LEVEL + 1, world.getSurfaceHeight(spawnX, spawnZ) + 2);

  const player = new Player(spawnX, getSafeSpawnY(), spawnZ);
  player.yaw = Math.PI * 0.25;
  player.pitch = -0.15;

  // Restore saved gameMode, spectator speed, and Survival vitals/inventory
  const saved = loadPlayerState();
  if (saved) {
    if (saved.gameMode) player.gameMode = saved.gameMode;
    if (saved.spectatorSpeed) player.spectatorSpeed = saved.spectatorSpeed;
    if (saved.survival) survival.applySnapshot(saved.survival);
  }

  const controls = new Controls(renderer.webgl.domElement, player);
  const physics = new VoxelPhysics((wx, wy, wz) => world.getBlock(wx, wy, wz));

  let chat!: ChatOverlay;
  let vitals!: VitalsHUD;

  function respawnPlayer(): void {
    const sy = getSafeSpawnY();
    player.position.set(spawnX, sy, spawnZ);
    player.velocity.set(0, 0, 0);
    survival.respawn(sy);
    vitals.setDead(false);
    controls.setEnabled(true);
    controls.lockPointer();
    savePlayerState(player, survival);
    chat.addMessage('Respawned at spawn.', 'system');
  }

  vitals = new VitalsHUD(() => respawnPlayer());

  function syncModeUI(): void {
    const rules = GAME_MODE_RULES[player.gameMode];
    hud.setGameMode(player.gameMode, player.spectatorSpeed);
    vitals.setVisible(rules.hasVitals);
    vitals.setDead(rules.hasVitals && survival.isDead);
    hud.updateInventoryCounts(rules.hasVitals ? survival.inventory : null);
  }

  function switchGameMode(mode: GameMode): void {
    const prevMode = player.gameMode;
    player.gameMode = mode;
    survival.resetMining();
    survival.resetFallTracking(player.position.y);

    if (mode === 'spectator') {
      player.resetMovementFlags();
      player.velocity.set(0, 0, 0);
    } else if (prevMode === 'spectator') {
      player.velocity.set(0, 0, 0);
      if (physics.ensureUnstuck(player)) {
        chat.addMessage('Moved to safe surface position.', 'system');
      }
      survival.resetFallTracking(player.position.y);
    }

    syncModeUI();
    savePlayerState(player, survival);
    const label = GAME_MODE_RULES[mode].label;
    chat.addMessage(`Game mode set to ${label}`, 'system');
    chat.showBanner(`${label} Mode`);
  }

  chat = new ChatOverlay(
    (raw) => {
      const parsed = parseCommand(raw, player.position);
      switch (parsed.kind) {
        case 'gamemode':
          switchGameMode(parsed.mode);
          break;
        case 'tp':
          player.position.set(parsed.x, parsed.y, parsed.z);
          player.velocity.set(0, 0, 0);
          survival.resetFallTracking(parsed.y);
          chat.addMessage(
            `Teleported to ${parsed.x.toFixed(1)}, ${parsed.y.toFixed(1)}, ${parsed.z.toFixed(1)}`,
            'system',
          );
          break;
        case 'kill':
          if (GAME_MODE_RULES[player.gameMode].hasVitals) {
            survival.damage(999);
            vitals.flashDamage();
            vitals.setDead(true);
            controls.setEnabled(false);
            controls.unlockPointer();
            savePlayerState(player, survival);
            chat.addMessage('Player died.', 'system');
          } else {
            player.position.set(spawnX, getSafeSpawnY(), spawnZ);
            player.velocity.set(0, 0, 0);
            chat.addMessage('Player respawned at spawn.', 'system');
          }
          break;
        case 'help':
          chat.addMessage('Commands: /gamemode <s|c|sp|0-3>, /gm <alias>, /tp <x> <y> <z>, /kill, /help', 'system');
          break;
        case 'error':
          chat.addMessage(parsed.message, 'error');
          break;
        case 'chat':
          if (parsed.message) {
            chat.addMessage(`<Player> ${parsed.message}`, 'chat');
          }
          break;
      }
    },
    (shouldRelock) => {
      if (GAME_MODE_RULES[player.gameMode].hasVitals && survival.isDead) return;
      controls.setEnabled(true);
      if (shouldRelock) {
        controls.lockPointer();
      }
    },
  );
  chat.addMessage('Press T or / to open chat (/help for commands).', 'system');
  syncModeUI();
  if (GAME_MODE_RULES[player.gameMode].hasVitals && survival.isDead) {
    controls.setEnabled(false);
  }

  // Wireframe selection highlight box
  const highlightGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004));
  const highlightMat = new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.78 });
  const highlightMesh = new THREE.LineSegments(highlightGeo, highlightMat);
  highlightMesh.visible = false;
  renderer.scene.add(highlightMesh);

  // Progressive crack overlay for Survival mining
  const crackTextures = createCrackTextures();
  const crackGeo = new THREE.BoxGeometry(1.008, 1.008, 1.008);
  const crackMat = new THREE.MeshBasicMaterial({
    map: crackTextures[0],
    transparent: true,
    depthWrite: false,
  });
  const crackMesh = new THREE.Mesh(crackGeo, crackMat);
  crackMesh.visible = false;
  renderer.scene.add(crackMesh);

  const camera = renderer.camera;
  camera.rotation.order = 'YXZ';
  const eyePos = new THREE.Vector3();
  const lookDir = new THREE.Vector3();

  let currentHit: RaycastHit | null = null;
  let leftMouseDown = false;

  const domElement = renderer.webgl.domElement;
  domElement.addEventListener('contextmenu', (event) => event.preventDefault());

  function breakHitBlock(hit: RaycastHit): void {
    const def = getBlockDef(hit.blockId);
    if (!Number.isFinite(def.hardness)) return;
    if (world.setBlockImmediate(hit.x, hit.y, hit.z, BlockId.Air)) {
      particles.spawnBlockBreak(hit.x, hit.y, hit.z, hit.blockId);
      sound.playBreak(hit.blockId);
      if (GAME_MODE_RULES[player.gameMode].hasVitals) {
        survival.addBlock(hit.blockId, 1);
        hud.updateInventoryCounts(survival.inventory);
        savePlayerState(player, survival);
      }
    }
  }

  domElement.addEventListener('mousedown', (event) => {
    sound.unlock();
    if (event.button === 0) {
      leftMouseDown = true;
    }
    if (chat.isOpen || !controls.isLocked || !currentHit) return;

    const rules = GAME_MODE_RULES[player.gameMode];
    if (rules.hasVitals && survival.isDead) return;

    if (event.button === 0 && rules.canBreak && rules.instantBreak) {
      breakHitBlock(currentHit);
    } else if (event.button === 2 && rules.canPlace) {
      const px = currentHit.x + currentHit.normalX;
      const py = currentHit.y + currentHit.normalY;
      const pz = currentHit.z + currentHit.normalZ;

      if (py >= 0 && py < CHUNK_HEIGHT && !player.intersectsBlock(px, py, pz)) {
        const selectedBlock = hud.getSelectedBlock();
        if (rules.hasVitals && !survival.consumeBlock(selectedBlock)) {
          return;
        }
        if (world.setBlockImmediate(px, py, pz, selectedBlock)) {
          sound.playPlace(selectedBlock);
          if (rules.hasVitals) {
            hud.updateInventoryCounts(survival.inventory);
            savePlayerState(player, survival);
          }
        }
      }
    }
  });

  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) {
      leftMouseDown = false;
      survival.resetMining();
    }
  });

  window.addEventListener('blur', () => {
    leftMouseDown = false;
    survival.resetMining();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      leftMouseDown = false;
      survival.resetMining();
      savePlayerState(player, survival);
    }
  });

  window.addEventListener('beforeunload', () => {
    savePlayerState(player, survival);
  });

  window.addEventListener('keydown', (event) => {
    if (chat.isOpen) return;

    if (event.code === 'KeyT' || event.key === '/') {
      event.preventDefault();
      leftMouseDown = false;
      survival.resetMining();
      controls.setEnabled(false);
      controls.unlockPointer();
      chat.openChat(event.key === '/' ? '/' : '');
      return;
    }

    if (event.code === 'F3') {
      event.preventDefault();
      hud.toggleDebug();
      return;
    }
    if (player.gameMode !== 'spectator' && event.code.startsWith('Digit')) {
      const digit = Number(event.code.slice(5));
      if (digit >= 1 && digit <= 9) {
        hud.setSelectedIndex(digit - 1);
      }
    }
  });

  window.addEventListener(
    'wheel',
    (event) => {
      if (chat.isOpen || event.deltaY === 0) return;
      if (player.gameMode === 'spectator') {
        const speedStep = event.deltaY < 0 ? 1 : -1;
        player.adjustSpectatorSpeed(speedStep);
        hud.setGameMode('spectator', player.spectatorSpeed);
        savePlayerState(player, survival);
      } else {
        const delta = event.deltaY > 0 ? 1 : -1;
        hud.setSelectedIndex(hud.getSelectedIndex() + delta);
      }
    },
    { passive: true },
  );

  let lastTime = performance.now();
  let accumulator = 0;
  let smoothedFps = 60;
  let stepCooldown = 0;
  let stateSaveTimer = 0;

  function animate(now: number): void {
    requestAnimationFrame(animate);
    const frameDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (frameDt > 0) {
      const instantFps = 1 / frameDt;
      smoothedFps = smoothedFps * 0.9 + instantFps * 0.1;
    }

    const rules = GAME_MODE_RULES[player.gameMode];
    accumulator += frameDt;
    const rawInput = controls.getMovementInput();
    const input = rules.hasVitals && !survival.canSprint
      ? { ...rawInput, sprint: false }
      : rawInput;

    while (accumulator >= FIXED_DT) {
      physics.step(player, input, FIXED_DT, rules);
      accumulator -= FIXED_DT;
    }

    if (rules.hasVitals) {
      const dmg = survival.update(
        frameDt,
        player.position.y,
        player.onGround,
        player.inWater,
        player.sprinting,
      );
      if (dmg > 0) {
        vitals.flashDamage();
        sound.playBreak(BlockId.Dirt);
        savePlayerState(player, survival);
        if (survival.isDead) {
          leftMouseDown = false;
          survival.resetMining();
          vitals.setDead(true);
          controls.setEnabled(false);
          controls.unlockPointer();
          chat.addMessage('You fell from a high place.', 'system');
        }
      }
      vitals.update(frameDt, survival.health, survival.hunger);

      // Periodic vitals persistence during Survival play
      stateSaveTimer += frameDt;
      if (stateSaveTimer >= 3.0) {
        stateSaveTimer = 0;
        savePlayerState(player, survival);
      }
    }

    const horizSpeed = Math.hypot(player.velocity.x, player.velocity.z);
    stepCooldown -= frameDt;
    if (
      rules.canCollide &&
      horizSpeed > 1.2 &&
      (player.onGround || player.inWater) &&
      stepCooldown <= 0
    ) {
      sound.playStep(player.inWater);
      stepCooldown = player.sprinting ? 0.28 : player.crouching ? 0.52 : 0.38;
    }

    player.getEyePosition(frameDt, eyePos);
    camera.position.copy(eyePos);
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
    renderer.updateFov(player.sprinting ? SPRINT_FOV : BASE_FOV, frameDt);
    renderer.setUnderwater(player.headInWater);
    hud.setUnderwater(player.headInWater);

    particles.update(frameDt);
    chat.update(frameDt);

    if ((rules.canBreak || rules.canPlace) && !(rules.hasVitals && survival.isDead)) {
      camera.getWorldDirection(lookDir);
      currentHit = raycastVoxels(
        eyePos.x,
        eyePos.y,
        eyePos.z,
        lookDir.x,
        lookDir.y,
        lookDir.z,
        REACH_DISTANCE,
        (wx, wy, wz) => world.getBlock(wx, wy, wz),
      );
    } else {
      currentHit = null;
    }

    if (currentHit) {
      highlightMesh.position.set(currentHit.x + 0.5, currentHit.y + 0.5, currentHit.z + 0.5);
      highlightMesh.visible = true;
    } else {
      highlightMesh.visible = false;
    }

    if (
      rules.hasVitals &&
      !rules.instantBreak &&
      leftMouseDown &&
      controls.isLocked &&
      !chat.isOpen &&
      !survival.isDead &&
      currentHit
    ) {
      const def = getBlockDef(currentHit.blockId);
      const broke = survival.advanceMining(
        { x: currentHit.x, y: currentHit.y, z: currentHit.z, blockId: currentHit.blockId, hardness: def.hardness },
        frameDt,
      );
      if (broke) {
        crackMesh.visible = false;
        breakHitBlock(currentHit);
      } else if (survival.miningProgress > 0) {
        const stage = Math.min(9, Math.floor(survival.miningProgress * 10));
        crackMat.map = crackTextures[stage] ?? crackTextures[0]!;
        crackMat.needsUpdate = true;
        crackMesh.position.set(currentHit.x + 0.5, currentHit.y + 0.5, currentHit.z + 0.5);
        crackMesh.visible = true;
      } else {
        crackMesh.visible = false;
      }
    } else {
      crackMesh.visible = false;
      survival.resetMining();
    }

    world.update(player.position.x, player.position.z);

    const motionState =
      player.gameMode === 'spectator'
        ? `Noclip (${player.spectatorSpeed} m/s)`
        : player.headInWater
          ? 'Underwater'
          : player.inWater
            ? 'Swimming'
            : player.sprinting
              ? 'Sprinting'
              : player.crouching
                ? 'Crouching'
                : player.onGround
                  ? 'Ground'
                  : 'Air';

    hud.update(frameDt, controls.isLocked || chat.isOpen || (rules.hasVitals && survival.isDead), {
      fps: smoothedFps,
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      yaw: player.yaw,
      state: `${rules.label} · ${motionState}`,
      loadedChunks: world.getLoadedChunkCount(),
      queuedChunks: world.getPendingChunkCount(),
      savedEdits: world.getSavedEditCount(),
      hit: currentHit,
    });

    renderer.render();
  }

  requestAnimationFrame(animate);
}

main();
