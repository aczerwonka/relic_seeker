import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PhysicsRaycastResult } from '@babylonjs/core/Physics/physicsRaycastResult';
import type { PhysicsEngine } from '@babylonjs/core/Physics/v2/physicsEngine';
import type { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';

export interface RayHit { point: Vector3; normal: Vector3; body: PhysicsBody | undefined; distance: number }

/** Physics raycasts against the world layer (1); the returned object is reused by the next cast. */
export class Rays {
  private res = new PhysicsRaycastResult();
  private hit: RayHit = { point: new Vector3(), normal: new Vector3(), body: undefined, distance: 0 };
  private engine: PhysicsEngine;
  constructor(scene: Scene) { this.engine = scene.getPhysicsEngine() as PhysicsEngine; }
  cast(from: Vector3, to: Vector3): RayHit | null {
    this.engine.raycastToRef(from, to, this.res, { collideWith: 1, membership: 1 });
    if (!this.res.hasHit) return null;
    this.hit.point.copyFrom(this.res.hitPointWorld);
    this.hit.normal.copyFrom(this.res.hitNormalWorld);
    this.hit.body = this.res.body;
    this.hit.distance = Vector3.Distance(from, this.hit.point);
    return this.hit;
  }
}
