"use client";

import Image from 'next/image';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Code2, Cloud, Headphones, Rocket, Shield, Users } from 'lucide-react';
import styles from './About.module.css';

const features = [
  {
    icon: Code2,
    title: 'Desenvolvimento',
    description: 'Software sob medida e APIs robustas'
  },
  {
    icon: Cloud,
    title: 'Cloud & Infra',
    description: 'Gerenciamento e infraestrutura cloud'
  },
  {
    icon: Headphones,
    title: 'Helpdesk',
    description: 'Suporte técnico especializado'
  },
  {
    icon: Rocket,
    title: 'Transformação',
    description: 'Inovação e transformação digital'
  },
  {
    icon: Shield,
    title: 'Segurança',
    description: 'Proteção e compliance de dados'
  },
  {
    icon: Users,
    title: 'Gestão',
    description: 'Projetos e equipes ágeis'
  }
];

export default function About() {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="about" className={styles.about} ref={ref}>
      <div className={styles.container}>
        {/* Image Side */}
        <motion.div 
          className={styles.imageWrapper}
          initial={{ opacity: 0, x: -50 }}
          animate={isInView ? { opacity: 1, x: 0 } : {}}
          transition={{ duration: 0.6 }}
        >
          <div className={styles.aboutImage}>
            <Image
              src="/images/newtech.jpg"
              alt="Sobre Nós"
              fill
              className={styles.image}
            />
            <div className={styles.imageOverlay} />
          </div>
          
          {/* Floating badge */}
          <motion.div 
            className={styles.badge}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={isInView ? { opacity: 1, scale: 1 } : {}}
            transition={{ duration: 0.6, delay: 0.3 }}
          >
            <div className={styles.badgeIcon}>✨</div>
            <div>
              <h4>10+ Anos</h4>
              <p>De Excelência</p>
            </div>
          </motion.div>
        </motion.div>

        {/* Content Side */}
        <motion.div 
          className={styles.content}
          initial={{ opacity: 0, x: 50 }}
          animate={isInView ? { opacity: 1, x: 0 } : {}}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          <span className={styles.subtitle}>Quem Somos</span>
          <h2 className={styles.title}>Sobre Nós</h2>
          <p className={styles.description}>
            Somos especialistas em <strong>desenvolvimento de software</strong>, integrações, APIs, 
            gerenciamento de infraestrutura, Cloud, Helpdesk, gestão de projetos e 
            <strong> transformação digital</strong>. Nossa missão é transformar desafios em 
            oportunidades com tecnologia.
          </p>

          {/* Features Grid */}
          <div className={styles.features}>
            {features.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={index}
                  className={styles.featureCard}
                  initial={{ opacity: 0, y: 20 }}
                  animate={isInView ? { opacity: 1, y: 0 } : {}}
                  transition={{ duration: 0.5, delay: 0.4 + index * 0.1 }}
                  whileHover={{ scale: 1.05, translateY: -5 }}
                >
                  <div className={styles.featureIcon}>
                    <Icon size={24} />
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
