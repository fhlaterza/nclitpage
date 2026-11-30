import Image, { getImageProps } from "next/image";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEnvelope, faPhone } from "@fortawesome/free-solid-svg-icons";
import Header from "./components/Header/Header";
import Footer from "./components/Footer/Footer";
import styles from "./page.module.css";

const heroSizes = "(max-width: 820px) 92vw, (max-width: 1200px) 42vw, 540px";

const { props: dataCenterImage } = getImageProps({
  src: "/images/hero-data-center.webp",
  alt: "",
  fill: true,
  sizes: heroSizes,
});

const services = [
  { title: "Desenvolvimento sob medida", description: "Aplicações e ferramentas para digitalizar processos e atender às necessidades específicas da sua operação." },
  { title: "Integrações e APIs", description: "Conectamos sistemas para automatizar a troca de dados e reduzir o retrabalho entre equipes." },
  { title: "Infraestrutura e cloud", description: "Planejamento e gestão de ambientes locais e em nuvem para sustentar a operação." },
  { title: "Consultoria e suporte TOTVS", description: "Apoio na evolução e no uso do ERP, alinhado aos processos da sua empresa." },
  { title: "Suporte técnico e helpdesk", description: "Atendimento aos usuários e acompanhamento dos incidentes que afetam o dia a dia." },
  { title: "Transformação digital", description: "Priorização e gestão de projetos de tecnologia com foco nos objetivos do negócio." },
];

export default function Home() {
  return (
    <div className={styles.site}>
      <a className={styles.skipLink} href="#conteudo">Ir para o conteúdo</a>
      <Header />
      <main id="conteudo" className={styles.main} tabIndex={-1}>
        <section id="hero" className={styles.hero} aria-labelledby="home-title">
          <div className={styles.heroInner}>
            <div>
              <h1 id="home-title">Tecnologia para a sua operação evoluir.</h1>
              <p>Desenvolvimento de software, integrações e gestão de TI para empresas que precisam conectar sistemas e simplificar processos.</p>
              <div className={styles.actions}>
                <a className={styles.button} href="#contact">Fale com a NCL IT</a>
                <a className={styles.secondary} href="#services">Conheça os serviços</a>
              </div>
            </div>
            <picture className={styles.heroImage}>
              <source media="(prefers-color-scheme: dark)" srcSet={dataCenterImage.srcSet} sizes={heroSizes} />
              <Image src="/images/hero-logistica.webp" alt="" fill sizes={heroSizes} loading="eager" fetchPriority="high" />
            </picture>
          </div>
        </section>

        <section id="services" className={styles.section} aria-labelledby="services-title">
          <h2 id="services-title">Nossos serviços</h2>
          <p className={styles.intro}>Da criação de software à gestão da infraestrutura e ao suporte aos usuários.</p>
          <ul className={styles.cards}>
            {services.map(({ title, description }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="about" className={`${styles.section} ${styles.about}`} aria-labelledby="about-title">
          <div>
            <h2 id="about-title">Sobre a NCL IT</h2>
            <p>A NCL IT é uma consultoria de tecnologia com experiência em desenvolvimento de software e gestão de TI para operações logísticas. Trabalhamos com sua equipe para entender os processos, definir prioridades e acompanhar a implementação.</p>
          </div>
          <Image
            className={styles.collaborationImage}
            src="/images/colaboracao-ncl-it.webp"
            alt="Três profissionais trabalhando juntos em um notebook"
            width={960}
            height={720}
            sizes="(max-width: 820px) 92vw, (max-width: 1200px) 52vw, 640px"
          />
        </section>

        <section id="contact" className={`${styles.section} ${styles.contact}`} aria-labelledby="contact-title">
          <div>
            <h2 id="contact-title">Vamos conversar?</h2>
            <p>Conte o que sua empresa precisa desenvolver, integrar ou melhorar.</p>
          </div>
          <address>
            <a className={styles.button} href="https://wa.me/5511966113531">Conversar pelo WhatsApp</a>
            <a href="mailto:ncl_it@nclit.com.br">
              <FontAwesomeIcon icon={faEnvelope} aria-hidden="true" className={styles.contactIcon} />
              <span>ncl_it@nclit.com.br</span>
            </a>
            <a href="tel:+5511966113531">
              <FontAwesomeIcon icon={faPhone} aria-hidden="true" className={styles.contactIcon} />
              <span>+55 11 96611-3531</span>
            </a>
          </address>
        </section>
      </main>
      <Footer />
    </div>
  );
}
