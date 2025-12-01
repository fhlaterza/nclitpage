"use client";

import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { 
  Code, 
  Lightbulb, 
  Package, 
  Cloud, 
  Network, 
  Headphones,
  ArrowRight,
  Zap
} from 'lucide-react';
import styles from './Services.module.css';

const services = [
  {
    icon: Code,
    title: "Desenvolvimento de Software",
    description: "Soluções personalizadas e escaláveis para seu negócio",
    color: "#892CDC"
  },
  {
    icon: Lightbulb,
    title: "Transformação Digital",
    description: "Consultoria estratégica para modernizar seus processos",
    color: "#52057B"
  },
  {
    icon: Package,
    title: "Consultoria TOTVS",
    description: "Suporte especializado e otimização de sistemas TOTVS",
    color: "#e0bcdd"
  },
  {
    icon: Cloud,
    title: "Infraestrutura Cloud",
    description: "Gestão completa de ambientes cloud e infraestrutura",
    color: "#892CDC"
  },
  {
    icon: Network,
    title: "Integrações & APIs",
    description: "Conexão inteligente entre sistemas e plataformas",
    color: "#52057B"
  },
  {
    icon: Headphones,
    title: "Suporte Técnico",
    description: "Helpdesk especializado e suporte contínuo",
    color: "#e0bcdd"
  }
];

export default function Services() {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="services" className={styles.services} ref={ref}>
      <div className={styles.container}>
        {/* Header */}
        <motion.div 
          className={styles.header}
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
        >
          <span className={styles.subtitle}>
            <Zap size={20} />
            O que fazemos
          </span>
          <h2 className={styles.title}>Nossos Serviços</h2>
          <p className={styles.description}>
            Oferecemos uma gama completa de serviços para impulsionar a transformação digital da sua empresa. 
            De soluções personalizadas a suporte técnico, estamos aqui para ajudar você a alcançar o próximo nível com tecnologia.
          </p>
        </motion.div>

        {/* Services Grid */}
        <div className={styles.grid}>
          {services.map((service, index) => {
            const Icon = service.icon;
            return (
              <motion.div
                key={index}
                className={styles.card}
                initial={{ opacity: 0, y: 30 }}
                animate={isInView ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, delay: 0.2 + index * 0.1 }}
                whileHover={{ y: -10 }}
              >
                <div className={styles.cardGlow} style={{ background: service.color }} />
                
                <div className={styles.iconWrapper}>
                  <Icon size={32} />
                </div>

                <h3 className={styles.cardTitle}>{service.title}</h3>
                <p className={styles.cardDescription}>{service.description}</p>

                <motion.button 
                  className={styles.cardButton}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  Saiba mais
                  <ArrowRight size={16} />
                </motion.button>
              </motion.div>
            );
          })}
        </div>

        {/* CTA Section */}
        <motion.div 
          className={styles.cta}
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, delay: 0.8 }}
        >
          <h3>Pronto para transformar seu negócio?</h3>
          <p>Entre em contato e descubra como podemos ajudar</p>
          <a href="#contact" className={styles.ctaButton}>
            Fale Conosco
            <ArrowRight size={20} />
          </a>
        </motion.div>
      </div>

      {/* Background decoration */}
      <div className={styles.bgDecoration}>
        <div className={styles.circle1} />
        <div className={styles.circle2} />
      </div>
    </section>
  );
}
