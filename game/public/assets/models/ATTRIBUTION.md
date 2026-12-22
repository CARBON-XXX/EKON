# 3D Model Asset Attribution (`game/public/assets/models/`)

## Sculpted Rigged Hand Models (`enemy_hand_left.glb`, `enemy_hand_right.glb`)

- **Project**: Immersive Web Working Group — `webxr-input-profiles` (`@webxr-input-profiles/assets@1.0.20`, `generic-hand` profile)
- **Repository**: https://github.com/immersive-web/webxr-input-profiles
- **Direct Download URLs**:
  - `enemy_hand_left.glb`: https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/left.glb
  - `enemy_hand_right.glb`: https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/right.glb
- **License**: **MIT License** (Copyright (c) 2019 Amazon)
  - License URL: https://github.com/immersive-web/webxr-input-profiles/blob/main/packages/assets/LICENSE.md
- **Usage & Adaptation in EKON**:
  - Loaded via Three.js `useGLTF` and cloned with `SkeletonUtils.clone` in `game/src/scene/BlackMistBoss.tsx`.
  - Anatomically paired across the table (`enemy_hand_right.glb` on viewer-left as the adversary's right hand; `enemy_hand_left.glb` on viewer-right as the adversary's left hand).
  - Posed via forward kinematics across all 25 WebXR phalanx joints into a poised, arched tabletop card-player resting pose with subtle live finger breathing/tapping and dynamic card-slap opening.
  - Shaded with an original procedural matte pebbled kidskin/calfskin dress-glove PBR texture set (charcoal-espresso albedo, micro-pebble & classic 3-point back-of-hand silking bump map, and matte 0.72–0.88 roughness map) paired with custom tailored matte charcoal-wool overcoat sleeves.
