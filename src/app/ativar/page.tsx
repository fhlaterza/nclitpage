import Header from "../components/Header/Header";
import Footer from "../components/Footer/Footer";
import { AccountForm } from "../components/CustomerArea";
import styles from "../components/CustomerArea.module.css";

export default function Page() {
  return (
    <>
      <Header />
      <main className={styles.main}>
        <h1>Defina sua senha</h1>
        <AccountForm mode="activation" />
      </main>
      <Footer />
    </>
  );
}
