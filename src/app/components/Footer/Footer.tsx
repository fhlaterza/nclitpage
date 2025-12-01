"use client";

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Heart, Mail, Phone, MapPin, Linkedin, Github, Twitter } from 'lucide-react';
import styles from './Footer.module.css';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  const footerLinks = [
    { title: 'Sobre Nós', href: '/#about' },
    { title: 'Serviços', href: '/#services' },
    { title: 'Contato', href: '/#contact' },
    { title: 'Login', href: '/login' }
  ];

  const socialLinks = [
    { icon: Linkedin, href: '#', label: 'LinkedIn' },
    { icon: Github, href: '#', label: 'GitHub' },
    { icon: Twitter, href: '#', label: 'Twitter' }
  ];

  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        {/* Top Section */}
        <div className={styles.topSection}>
          {/* Brand Column */}
          <div className={styles.brandColumn}>
            <h3 className={styles.brandName}>NCL IT LTDA</h3>
            <p className={styles.brandTagline}>
              Transformando desafios em oportunidades através da tecnologia
            </p>
            
            {/* Social Links */}
            <div className={styles.socialLinks}>
              {socialLinks.map((social, index) => {
                const Icon = social.icon;
                return (
                  <motion.a
                    key={index}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.socialIcon}
                    whileHover={{ scale: 1.1, y: -3 }}
                    whileTap={{ scale: 0.95 }}
                    aria-label={social.label}
                  >
                    <Icon size={20} />
                  </motion.a>
                );
              })}
            </div>
          </div>

          {/* Links Column */}
          <div className={styles.linksColumn}>
            <h4 className={styles.columnTitle}>Links Rápidos</h4>
            <ul className={styles.linksList}>
              {footerLinks.map((link, index) => (
                <li key={index}>
                  <Link href={link.href} className={styles.footerLink}>
                    {link.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column */}
          <div className={styles.contactColumn}>
            <h4 className={styles.columnTitle}>Contato</h4>
            <ul className={styles.contactList}>
              <li>
                <Mail size={16} />
                <a href="mailto:ncl_it@nclit.com.br">ncl_it@nclit.com.br</a>
              </li>
              <li>
                <Phone size={16} />
                <a href="tel:+5511966113531">+55 11 96611-3531</a>
              </li>
              <li>
                <MapPin size={16} />
                <span>São Paulo, Brasil</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Divider */}
        <div className={styles.divider} />

        {/* Bottom Section */}
        <div className={styles.bottomSection}>
          <p className={styles.copyright}>
            &copy; {currentYear} NCL IT LTDA. Todos os direitos reservados.
          </p>
          <p className={styles.madeWith}>
            Feito com <Heart size={14} className={styles.heart} /> pela NCL IT
          </p>
        </div>
      </div>

      {/* Background decoration */}
      <div className={styles.bgGradient} />
    </footer>
  );
}
