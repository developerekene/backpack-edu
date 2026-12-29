import { createContext, useContext } from "react";
import { DROID_TECH_SIGNATURE } from "./signature";

export type DroidArchitectureContextValue = typeof DROID_TECH_SIGNATURE;

export const DroidArchitectureContext = createContext<DroidArchitectureContextValue>(
  DROID_TECH_SIGNATURE,
);

export const useDroidArchitecture = (): DroidArchitectureContextValue =>
  useContext(DroidArchitectureContext);
