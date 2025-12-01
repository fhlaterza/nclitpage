"use client";

import { useState } from 'react';
import { useActiveSection } from "@/hooks/useActiveSection";
import { useTheme } from "@/contexts/ThemeContext";
import NavLink from "../NavLink/NavLink";
import Link from 'next/link';
import Image from 'next/legacy/image';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, Moon, Sun } from 'lucide-react';
import styles from './Header.module.css';

export default function Header() {
  const active = useActiveSection(["about", "services", "contact"]);
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleMobileMenu = () => setMobileMenuOpen(!mobileMenuOpen);

  return (
    <motion.header 
      className={styles.header}
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className={styles.logo}>
        <Image
          src="/images/logo.jpeg"
          alt="Logo NCL IT"
          width={50}
          height={50}
          priority
        />
      </div>
      
      <Link href="https://nclit.com.br" passHref>
        <h1 className={styles.companyName}>NCL IT LTDA</h1>
      </Link>

      {/* Desktop Navigation */}
      <nav className={`${styles.nav} ${styles.desktopNav}`}>
        <NavLink 
          href="/#about" 
          sectionId="about"
          activeSection={active}
          className={styles.navlink}
          activeClassName={styles.active}
        >
          Sobre Nós
        </NavLink>
        <NavLink 
          href="/#services" 
          sectionId="services"
          activeSection={active}
          className={styles.navlink}
          activeClassName={styles.active}
        >
          Serviços
        </NavLink>
        <NavLink 
          href="/#contact" 
          sectionId="contact"
          activeSection={active}
          className={styles.navlink}
          activeClassName={styles.active}
        >
          Contato
        </NavLink>
        <NavLink 
          href="/login" 
          className={styles.navlink}
          activeClassName={styles.active}
        >
          Login
        </NavLink>
        
        {/* Dark Mode Toggle */}
        <motion.button
          onClick={toggleTheme}
          className={styles.themeToggle}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </motion.button>
      </nav>

      {/* Mobile Menu Button */}
      <div className={styles.mobileControls}>
        <motion.button
          onClick={toggleTheme}
          className={styles.themeToggleMobile}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </motion.button>
        
        <motion.button
          onClick={toggleMobileMenu}
          className={styles.hamburger}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </motion.button>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.nav
            className={styles.mobileNav}
            initial={{ opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '100%' }}
            transition={{ duration: 0.3 }}
          >
            <NavLink 
              href="/#about" 
              sectionId="about"
              activeSection={active}
              className={styles.mobileNavlink}
              activeClassName={styles.active}
              onClick={toggleMobileMenu}
            >
              Sobre Nós
            </NavLink>
            <NavLink 
              href="/#services" 
              sectionId="services"
              activeSection={active}
              className={styles.mobileNavlink}
              activeClassName={styles.active}
              onClick={toggleMobileMenu}
            >
              Serviços
            </NavLink>
            <NavLink 
              href="/#contact" 
              sectionId="contact"
              activeSection={active}
              className={styles.mobileNavlink}
              activeClassName={styles.active}
              onClick={toggleMobileMenu}
            >
              Contato
            </NavLink>
            <NavLink 
              href="/login" 
              className={styles.mobileNavlink}
              activeClassName={styles.active}
              onClick={toggleMobileMenu}
            >
              Login
            </NavLink>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
