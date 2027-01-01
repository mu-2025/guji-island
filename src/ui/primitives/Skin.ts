import { createContext, useContext } from "react";

export type Skin = "companion" | "classic";
export const defaultSkin: Skin = "companion";
const SkinContext = createContext<Skin>(defaultSkin);
export const SkinProvider = SkinContext.Provider;

export function useSkin() {
  return useContext(SkinContext);
}
