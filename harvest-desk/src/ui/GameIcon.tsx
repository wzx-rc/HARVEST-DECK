import { useState } from "react";
import icons from "../core/data/skillIcons.json";
import { Icon } from "./icons";

/**
 * The game's own pictures for skills, skill trees and a few items. Only their addresses are in
 * the app (scripts/gen-skill-icons.py): they are loaded from the game's servers when shown.
 */
const SKILLS = icons.skills as Record<string, string>;
const TREES = icons.trees as Record<string, string>;
const ITEMS = icons.items as Record<string, string>;

function Pic({ url, fallback, size, className }: { url?: string; fallback: string; size: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <Icon name={fallback} size={Math.round(size * 0.8)} />;
  return (
    <img className={"gameimg " + (className ?? "")} src={url} alt="" width={size} height={size} loading="lazy" draggable={false}
      referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
}

export const SkillIcon = ({ name, size = 36 }: { name: string; size?: number }) => <Pic url={SKILLS[name]} fallback="flower" size={size} />;
export const TreeIcon = ({ tree, size = 24 }: { tree: string; size?: number }) => <Pic url={TREES[tree]} fallback="flower" size={size} />;
export const GameItemIcon = ({ name, size = 18, fallback = "flower" }: { name: "Ascension Shard" | "Ascension Crystal" | "Skill Point"; size?: number; fallback?: string }) =>
  <Pic url={ITEMS[name]} fallback={fallback} size={size} className="inline" />;
