import { auth, ADMIN_EMAIL, isAdminUser } from "./firebase.js";
import { signInWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, signOut } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";

const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const senhaInput = document.getElementById("senha");
const toggleSenhaButton = document.getElementById("toggleSenha");
const errorMessage = document.getElementById("errorMessage");
const params = new URLSearchParams(window.location.search);
const redirectTarget = params.get("redirect") || "home.html";

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = emailInput.value.trim().toLowerCase();
  const senha = senhaInput.value.trim();

  try {
    await signInWithEmailAndPassword(auth, email, senha);
  } catch (error) {
    errorMessage.textContent = "E-mail ou senha incorretos. Tente novamente.";
    senhaInput.value = "";
    senhaInput.focus();
  }
});

toggleSenhaButton.addEventListener("click", () => {
  const isVisible = senhaInput.type === "text";
  senhaInput.type = isVisible ? "password" : "text";
  toggleSenhaButton.textContent = isVisible ? "Mostrar" : "Ocultar";
});

onAuthStateChanged(auth, async (user) => {
  if (!user) return;

  if (user.email?.toLowerCase() === ADMIN_EMAIL && !user.emailVerified) {
    try {
      await sendEmailVerification(user);
      errorMessage.textContent = "Confirme o endereço pelo link enviado ao e-mail antes de acessar o painel.";
    } catch (error) {
      errorMessage.textContent = "Confirme o e-mail pelo Firebase Authentication antes de acessar o painel.";
    }
    await signOut(auth);
    return;
  }

  if (!isAdminUser(user)) {
    errorMessage.textContent = "Esta conta não está autorizada para acessar o painel.";
    await signOut(auth);
    return;
  }

  window.location.href = redirectTarget;
});
