import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Ctx, Quality } from './contracts';
import { TIERS } from './Tiers';
import { Occlusion } from './Occlusion';
import { applyGrade, gradeOf } from './Environment';

export interface PipelineRig {
  setQuality(q: Quality): void;
  /** finale push 0..1: stronger, wider bloom and lifted exposure */
  setGlory(v: number): void;
  /** player multiplier on top of the zone exposure animated by Environment (1 = neutral) */
  setExposure(v: number): void;
  /** 0..1 red closing vignette */
  setHurt(v: number): void;
  dispose(): void;
}

export function createPipeline(ctx: Ctx, camera: Camera): PipelineRig {
  const { scene } = ctx;
  if (ctx.headless) {
    const no = (): void => undefined;
    return { setQuality: no, setGlory: no, setExposure: no, setHurt: no, dispose: no };
  }
  const grade = gradeOf(scene);
  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.vignetteEnabled = true;
  ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
  ip.vignetteStretch = 0.4;
  ip.vignetteCameraFov = 0.8;
  const curves = new ColorCurves();
  curves.globalSaturation = 6;
  // cool shadows against warm highlights
  curves.shadowsHue = 215; curves.shadowsDensity = 22;
  curves.highlightsHue = 34; curves.highlightsDensity = 18;
  ip.colorCurves = curves;
  ip.colorCurvesEnabled = true;

  const pipe = new DefaultRenderingPipeline('relicPipeline', true, scene, [camera]);
  pipe.bloomEnabled = true;
  pipe.bloomThreshold = 0.95;
  pipe.bloomScale = 0.5;
  let ao: Occlusion | null = null;
  let glory = 0, hurt = 0;

  const vignette = new Color4(0, 0, 0, 0);
  const look = (): void => {
    pipe.bloomWeight = 0.23 + glory * 0.5;
    vignette.set(hurt * 0.55, 0, 0, 0);
    ip.vignetteColor = vignette;
    ip.vignetteWeight = 1 + hurt * 7;
  };
  const setQuality = (q: Quality): void => {
    const ultra = q === 'ultra';
    pipe.bloomEnabled = TIERS[q].bloom;
    pipe.samples = ultra && !TIERS[q].ao ? 4 : 1;
    pipe.fxaaEnabled = !ultra;
    pipe.bloomKernel = ultra ? 96 : 64;
    pipe.sharpenEnabled = ultra;
    if (ultra) { pipe.sharpen.edgeAmount = 0.18; pipe.sharpen.colorAmount = 1; }
    ao?.dispose();
    ao = TIERS[q].ao ? new Occlusion(scene, camera, TIERS[q].ao, ultra ? 4 : 1) : null; // the first pass of the camera owns the scene's target
  };
  look();
  setQuality(ctx.quality);
  applyGrade(scene);

  return {
    setQuality,
    setGlory(v) { glory = v; grade.glory = v; look(); applyGrade(scene); },
    setExposure(v) { grade.user = v; applyGrade(scene); },
    setHurt(v) { if (v !== hurt) { hurt = v; look(); } },
    dispose() { ao?.dispose(); pipe.dispose(); },
  };
}
