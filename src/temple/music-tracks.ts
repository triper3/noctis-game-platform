import type { TempleMusicTrack } from "./audio";

export const MUSIC_CREDITS = [
  { id: "outer", title: "Ancient Temple", author: "Alexandr Zhelanov", phase: "外庭 · 第 1–4 关", file: "outer-sanctum.mp3", source: "https://opengameart.org/content/ancient-temple", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" },
  { id: "sunken", title: "Nautilus", author: "poinl", phase: "地下殿堂 · 第 5–8 关", file: "sunken-halls.mp3", source: "https://opengameart.org/content/nautilus", license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
  { id: "stellar", title: "Another space background track", author: "yd", phase: "星渊深处 · 第 9–10 关", file: "stellar-heart.mp3", source: "https://opengameart.org/content/another-space-background-track", license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
];

export function musicForLevel(level: number): TempleMusicTrack {
  const credit = MUSIC_CREDITS[level <= 4 ? 0 : level <= 8 ? 1 : 2];
  return { id: credit.id, title: credit.title, src: `${import.meta.env.BASE_URL}audio/temple/${credit.file}` };
}
