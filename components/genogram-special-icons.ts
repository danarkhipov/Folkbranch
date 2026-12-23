// Project-specific outlines matching the 24px icon grid used by Lucide and Tabler.
import { createLucideIcon } from 'lucide-react'

export const SPECIAL_MARKER_ICONS = {
  "own:ortho": createLucideIcon("FolkbranchOrtho", [["path", {"d": "M12 2v20M8 6h8M5 10h14M8 15l8 3", "key": "ortho-0"}]]),
  "own:lest": createLucideIcon("FolkbranchLest", [["path", {"d": "M12 15c-4-1.5-7-3.5-7-7a7 6 0 0 1 14 0c0 3.5-3 5.5-7 7zM12 15l-7 7h7zM12 15l7 7h-7z", "key": "lest-0"}]]),
  "own:dome": createLucideIcon("FolkbranchDome", [["path", {"d": "M12 2v5M9.5 4h5M12 7c-4 3-6 5-6 8a4 4 0 0 0 2 3h8a4 4 0 0 0 2-3c0-3-2-5-6-8zM8 18v4h8v-4", "key": "dome-0"}]]),
  "own:khach": createLucideIcon("FolkbranchKhach", [["path", {"d": "M12 4v12M5 10h14M10 2l2 2 2-2M3 8l2 2-2 2M21 8l-2 2 2 2", "key": "khach-0"}], ["circle", {"cx": "12", "cy": "19", "r": "3", "key": "khach-1"}]]),
  "own:dv": createLucideIcon("FolkbranchDv", [["circle", {"cx": "7.5", "cy": "8", "r": "5", "key": "dv-0"}], ["circle", {"cx": "16.5", "cy": "8", "r": "5", "key": "dv-1"}], ["path", {"d": "M7.5 13v9M4.5 19h6M16.5 13v9M13.5 19h6", "key": "dv-2"}]]),
  "own:dm": createLucideIcon("FolkbranchDm", [["circle", {"cx": "7", "cy": "14", "r": "5", "key": "dm-0"}], ["circle", {"cx": "14", "cy": "14", "r": "5", "key": "dm-1"}], ["path", {"d": "M10.5 10.5L16 5M12 5h4v4M17.5 10.5L22 6M18 6h4v4", "key": "dm-2"}]]),
  "own:latin": createLucideIcon("FolkbranchLatin", [["path", {"d": "M12 2v20M6 8h12", "key": "latin-0"}]]),
  "own:pray": createLucideIcon("FolkbranchPray", [["path", {"d": "M12 3c-1.5 1.5-2.5 3.5-2.5 6L9 13l-5 4.5L7.5 21l4.5-4.5V3zM12 3c1.5 1.5 2.5 3.5 2.5 6l.5 4 5 4.5-3.5 3.5-4.5-4.5", "key": "pray-0"}]]),
  "own:om": createLucideIcon("FolkbranchOm", [["path", {"d": "M4 8c1-2 3-2.5 4.5-2 2.5 1 2 5-1.5 6 3 0 5 1.5 5 4s-2 5-5 5c-2 0-3.5-1-4-2M9 12.5c3 0 4-2 6.5-2s4.5 1.5 4.5 4-1.5 4.5-3.5 4.5-2.5-1.5-2.5-3M13 4c1 2.5 5 2.5 6 0M16 2h.01", "key": "om-0"}]]),
  "own:biangles": createLucideIcon("FolkbranchBiangles", [["path", {"d": "M2 4h13L8.5 15zM9 9h13l-6.5 11z", "key": "biangles-0"}]]),
  "own:orphan": createLucideIcon("FolkbranchOrphan", [["path", {"d": "M3 4h6M15 4h6M12 7v4", "key": "orphan-0"}], ["circle", {"cx": "12", "cy": "16", "r": "5", "key": "orphan-1"}]]),
  "own:dot": createLucideIcon("FolkbranchDot", [["circle", {"cx": "12", "cy": "12", "r": "3.4", "key": "dot-0"}], ["circle", {"cx": "12", "cy": "12", "r": "1.7", "key": "dot-1"}], ["circle", {"cx": "12", "cy": "12", "r": "0.4", "key": "dot-2"}]]),
} as const
