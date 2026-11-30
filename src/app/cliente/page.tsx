import Header from "../components/Header/Header";
import Footer from "../components/Footer/Footer";
import { Dashboard } from "../components/CustomerArea";
import styles from "../components/CustomerArea.module.css";

export default function Page() {
  return (
    <>
      <Header />
      <main className={styles.main}>
        <h1>Área do Cliente</h1>
        <Dashboard />
      </main>
      <Footer />
    </>
  );
}
