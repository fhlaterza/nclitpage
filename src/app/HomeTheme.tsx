"use client";

import { useEffect, useState } from "react";
import Image, { getImageProps } from "next/image";
import styles from "./page.module.css";

type Theme = "light" | "dark";

const storageKey = "ncl-theme";
const systemPreference = "(prefers-color-scheme: dark)";
const heroSizes = "(max-width: 820px) 92vw, (max-width: 1200px) 42vw, 540px";

const { props: dataCenterImage } = getImageProps({
  src: "/images/hero-data-center.webp",
  alt: "",
  fill: true,
  sizes: heroSizes,
});

export default function HomeTheme() {
  const [choice, setChoice] = useState<Theme | null>(null);
  const [systemTheme, setSystemTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const media = window.matchMedia(systemPreference);
    function syncSystemTheme() {
      setSystemTheme(media.matches ? "dark" : "light");
    }

    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === "light" || saved === "dark") setChoice(saved);
    } catch {
      // A escolha continua funcionando quando o armazenamento está indisponível.
    }
    syncSystemTheme();
    media.addEventListener("change", syncSystemTheme);
    return () => media.removeEventListener("change", syncSystemTheme);
  }, []);

  useEffect(() => {
    if (choice) document.documentElement.dataset.nclTheme = choice;
    return () => { delete document.documentElement.dataset.nclTheme; };
  }, [choice]);

  function selectTheme(theme: Theme) {
    setChoice(theme);
    try {
      window.localStorage.setItem(storageKey, theme);
    } catch {
      // A escolha também vale só para esta visita.
    }
  }

  const active = choice ?? systemTheme;
  const darkImageMedia = choice === null ? systemPreference : choice === "dark" ? "all" : "not all";

  return (
    <div className={styles.heroVisual}>
      <div className={styles.themePicker} role="group" aria-label="Tema da página">
        <button type="button" aria-pressed={active === "light"} onClick={() => selectTheme("light")}>Claro</button>
        <button type="button" aria-pressed={active === "dark"} onClick={() => selectTheme("dark")}>Escuro</button>
      </div>
      <picture className={styles.heroImage}>
        <source media={darkImageMedia} srcSet={dataCenterImage.srcSet} sizes={heroSizes} />
        <Image src="/images/hero-logistica.webp" alt="" fill sizes={heroSizes} loading="eager" fetchPriority="high" />
      </picture>
    </div>
  );
}
