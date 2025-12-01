"use client";

import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import { Mail, Phone, MessageCircle, MapPin, Send } from 'lucide-react';
import styles from './Contact.module.css';

const contactMethods = [
  {
    icon: Mail,
    title: 'Email',
    value: 'ncl_it@nclit.com.br',
    link: 'mailto:ncl_it@nclit.com.br',
    color: '#892CDC'
  },
  {
    icon: Phone,
    title: 'Telefone',
    value: '+55 11 96611-3531',
    link: 'tel:+5511966113531',
    color: '#52057B'
  },
  {
    icon: MessageCircle,
    title: 'WhatsApp',
    value: '+55 11 96611-3531',
    link: 'https://wa.me/5511966113531',
    color: '#25D366'
  }
];

export default function Contact() {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="contact" className={styles.contact} ref={ref}>
      <div className={styles.container}>
        {/* Header */}
        <motion.div 
          className={styles.header}
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
        >
          <span className={styles.subtitle}>
            <Send size={20} />
            Fale conosco
          </span>
          <h2 className={styles.title}>Entre em Contato</h2>
          <p className={styles.description}>
            Estamos prontos para ajudar sua empresa a crescer com tecnologia!
            Entre em contato e descubra como podemos transformar seu negócio.
          </p>
        </motion.div>

        <div className={styles.content}>
          {/* Contact Methods */}
          <motion.div 
            className={styles.contactMethods}
            initial={{ opacity: 0, x: -30 }}
            animate={isInView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.2 }}
          >
            {contactMethods.map((method, index) => {
              const Icon = method.icon;
              return (
                <motion.a
                  key={index}
                  href={method.link}
                  target={method.link.startsWith('http') ? '_blank' : undefined}
                  rel={method.link.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className={styles.methodCard}
                  initial={{ opacity: 0, y: 20 }}
                  animate={isInView ? { opacity: 1, y: 0 } : {}}
                  transition={{ duration: 0.5, delay: 0.3 + index * 0.1 }}
                  whileHover={{ scale: 1.03, y: -5 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <div 
                    className={styles.methodIcon}
                    style={{ background: method.color }}
                  >
                    <Icon size={24} />
                  </div>
                  <div className={styles.methodInfo}>
                    <h3>{method.title}</h3>
                    <p>{method.value}</p>
                  </div>
                </motion.a>
              );
            })}

            {/* Location Card */}
            <motion.div
              className={styles.locationCard}
              initial={{ opacity: 0, y: 20 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: 0.6 }}
            >
              <div className={styles.locationIcon}>
                <MapPin size={24} />
              </div>
              <div className={styles.locationInfo}>
                <h3>Localização</h3>
                <p>São Paulo, Brasil</p>
              </div>
            </motion.div>
          </motion.div>

          {/* Contact Form (Glassmorphism) */}
          <motion.div 
            className={styles.formWrapper}
            initial={{ opacity: 0, x: 30 }}
            animate={isInView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.4 }}
          >
            <div className={styles.formCard}>
              <h3>Envie uma Mensagem</h3>
              <p className={styles.formDescription}>
                Preencha o formulário abaixo e entraremos em contato em breve
              </p>
              
              <form className={styles.form}>
                <div className={styles.formGroup}>
                  <label htmlFor="name">Nome</label>
                  <input 
                    type="text" 
                    id="name" 
                    placeholder="Seu nome completo"
                    required 
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="email">Email</label>
                  <input 
                    type="email" 
                    id="email" 
                    placeholder="seu@email.com"
                    required 
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="phone">Telefone</label>
                  <input 
                    type="tel" 
                    id="phone" 
                    placeholder="+55 (11) 99999-9999"
                  />
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="message">Mensagem</label>
                  <textarea 
                    id="message" 
                    rows={5}
                    placeholder="Como podemos ajudar?"
                    required
                  ></textarea>
                </div>

                <motion.button 
                  type="submit"
                  className={styles.submitButton}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  Enviar Mensagem
                  <Send size={18} />
                </motion.button>
              </form>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Background decoration */}
      <div className={styles.bgDecoration}>
        <div className={styles.blob1} />
        <div className={styles.blob2} />
      </div>
    </section>
  );
}
