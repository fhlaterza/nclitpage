"use client";

import Image from "next/image";
import Link from "next/link";
import { useActiveSection } from "@/hooks/useActiveSection";
import NavLink from "../NavLink/NavLink";
import styles from "./Header.module.css";

const navigation = [
  { section: "services", label: "Serviços" },
  { section: "about", label: "Sobre nós" },
  { section: "contact", label: "Contato" },
];

const sectionIds = navigation.map(({ section }) => section);

export default function Header() {
  const activeSection = useActiveSection(sectionIds);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          <Image src="/images/logo.jpeg" alt="" width={44} height={44} priority />
          <span>NCL IT LTDA</span>
        </Link>
        <nav className={styles.nav} aria-label="Navegação principal">
          {navigation.map(({ section, label }) => (
            <NavLink
              key={section}
              href={`/#${section}`}
              sectionId={section}
              activeSection={activeSection}
              activeClassName={styles.active}
            >
              {label}
            </NavLink>
          ))}
          <NavLink href="/cadastre-se" activeClassName={styles.active}>Cadastre-se</NavLink>
          <NavLink href="/login" className={styles.login} activeClassName={styles.active}>
            Área do Cliente
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
