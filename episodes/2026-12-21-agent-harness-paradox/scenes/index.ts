import type React from "react";
import type { SceneProps } from "@bentoreel/engine";
import { Ch01SurfaceMyth } from "./ch01-surface-myth.tsx";
import { Ch02OrthogonalSplit } from "./ch02-orthogonal-split.tsx";
import { Ch03OverconstraintTax } from "./ch03-overconstraint-tax.tsx";
import { Ch04ContractualLeverage } from "./ch04-contractual-leverage.tsx";
import { Ch05MinimalBoundary } from "./ch05-minimal-boundary.tsx";

export const scenes: Record<string, React.FC<SceneProps>> = {
  "ch01-surface-myth": Ch01SurfaceMyth,
  "ch02-orthogonal-split": Ch02OrthogonalSplit,
  "ch03-overconstraint-tax": Ch03OverconstraintTax,
  "ch04-contractual-leverage": Ch04ContractualLeverage,
  "ch05-minimal-boundary": Ch05MinimalBoundary,
};

export default scenes;
