import Header from "../components/Header/Header";
import Footer from "../components/Footer/Footer";
import { AccountForm } from "../components/CustomerArea";
import styles from "../components/CustomerArea.module.css";

export default function Page() {
  return (
    <>
      <Header />
      <main className={styles.main}>
        <h1>Cadastre-se</h1>
        <AccountForm mode="registration" />
      </main>
      <Footer />
    </>
  );
}
