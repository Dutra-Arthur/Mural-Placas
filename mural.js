import { auth, db, storage, isAdminUser } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  deleteDoc,
  doc,
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import {
  deleteObject,
  ref as storageRef,
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-storage.js";

const mural = document.getElementById("mural");
const placasCount = document.getElementById("placasCount");
const adicionarPlacaLink = document.getElementById("adicionarPlacaLink");
const filtrosPlacas = document.getElementById("filtrosPlacas");
const buscaPlaca = document.getElementById("buscaPlaca");
const filtroCurso = document.getElementById("filtroCurso");
const filtroAno = document.getElementById("filtroAno");
const limparFiltros = document.getElementById("limparFiltros");
const PLACAS_COLLECTION = "placas";
let placas = [];
let usuarioAutenticado = false;

const fotoDialog = document.createElement("dialog");
fotoDialog.className = "foto-dialog";

const fecharFotoButton = document.createElement("button");
fecharFotoButton.className = "foto-dialog-close";
fecharFotoButton.type = "button";
fecharFotoButton.textContent = "Fechar";
fecharFotoButton.addEventListener("click", () => fotoDialog.close());

const fotoAmpliada = document.createElement("img");
fotoDialog.append(fecharFotoButton, fotoAmpliada);
fotoDialog.addEventListener("click", (event) => {
  if (event.target === fotoDialog) fotoDialog.close();
});
fotoDialog.addEventListener("close", () => fotoAmpliada.removeAttribute("src"));
document.body.appendChild(fotoDialog);

function atualizarPlacasCount(total = placas.length) {
  placasCount.textContent = `${total} placa${total === 1 ? "" : "s"}`;
}

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function atualizarOpcoesFiltros() {
  if (!filtroCurso || !filtroAno) return;

  const cursos = [...new Set(placas.map((placa) => placa.curso?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const anos = [...new Set(placas.map((placa) => placa.anoSemestre?.trim()).filter(Boolean))].sort((a, b) => b.localeCompare(a, "pt-BR", { numeric: true }));

  const cursoAtual = filtroCurso.value;
  filtroCurso.innerHTML = '<option value="">Todos os cursos</option>';
  cursos.forEach((curso) => {
    const option = document.createElement("option");
    option.value = curso;
    option.textContent = curso;
    filtroCurso.appendChild(option);
  });
  if (cursos.includes(cursoAtual)) filtroCurso.value = cursoAtual;

  const anoAtual = filtroAno.value;
  filtroAno.innerHTML = '<option value="">Todos os períodos</option>';
  anos.forEach((ano) => {
    const option = document.createElement("option");
    option.value = ano;
    option.textContent = ano;
    filtroAno.appendChild(option);
  });
  if (anos.includes(anoAtual)) filtroAno.value = anoAtual;
}

function placasFiltradas() {
  const texto = normalizarTexto(buscaPlaca?.value);
  const curso = filtroCurso?.value || "";
  const ano = filtroAno?.value || "";

  return placas.filter((placa) => {
    const cursoDaPlaca = placa.curso || placa.nomeTurma || "";
    const turmaDaPlaca = placa.nomeTurma || "";
    const anoDaPlaca = placa.anoSemestre || "";

    const correspondeTexto = !texto || normalizarTexto(`${cursoDaPlaca} ${turmaDaPlaca} ${anoDaPlaca}`).includes(texto);
    const correspondeCurso = !curso || normalizarTexto(cursoDaPlaca) === normalizarTexto(curso);
    const correspondeAno = !ano || anoDaPlaca === ano;

    return correspondeTexto && correspondeCurso && correspondeAno;
  });
}

function criarListaRecolhivel(titulo, textoNomes) {
  const secao = document.createElement("section");
  secao.className = "placa-list-section";

  const botao = document.createElement("button");
  botao.className = "placa-list-toggle";
  botao.type = "button";
  botao.textContent = titulo;
  botao.setAttribute("aria-expanded", "false");

  const indicador = document.createElement("span");
  indicador.className = "placa-list-indicator";
  indicador.setAttribute("aria-hidden", "true");
  indicador.textContent = "+";
  botao.appendChild(indicador);

  const lista = document.createElement("ul");
  lista.hidden = true;

  const nomes = (textoNomes || "").split(/\r?\n/).filter((nome) => nome.trim());
  if (nomes.length === 0) {
    const item = document.createElement("li");
    item.textContent = "Nenhum informado.";
    lista.appendChild(item);
  } else {
    nomes.forEach((nome) => {
      const item = document.createElement("li");
      item.textContent = nome.trim();
      lista.appendChild(item);
    });
  }

  botao.addEventListener("click", () => {
    const expandida = botao.getAttribute("aria-expanded") === "true";
    botao.setAttribute("aria-expanded", String(!expandida));
    lista.hidden = expandida;
    indicador.textContent = expandida ? "+" : "-";
  });

  secao.append(botao, lista);
  return secao;
}

function renderizarMural() {
  mural.innerHTML = "";
  atualizarOpcoesFiltros();

  const placasVisiveis = placasFiltradas();

  if (placas.length === 0) {
    mural.innerHTML = `<div class="placa-card"><div class="placa-body"><p>Nenhuma placa adicionada ainda. Use o link acima para cadastrar uma nova placa.</p></div></div>`;
    atualizarPlacasCount(0);
    return;
  }

  if (placasVisiveis.length === 0) {
    mural.innerHTML = `<div class="placa-card"><div class="placa-body"><p>Nenhuma placa corresponde aos filtros selecionados.</p></div></div>`;
    atualizarPlacasCount(0);
    return;
  }

  placasVisiveis.forEach((placa) => {
    const card = document.createElement("article");
    card.className = "placa-card";

    const imageContainer = document.createElement(placa.imageData ? "button" : "div");
    imageContainer.className = "placa-image";
    if (placa.imageData) {
      imageContainer.type = "button";
      imageContainer.setAttribute("aria-label", `Ampliar foto da placa da turma ${placa.nomeTurma || "sem nome"}`);

      const imagem = document.createElement("img");
      imagem.src = placa.imageData;
      imagem.alt = `Placa da turma ${placa.nomeTurma || "sem nome"}`;
      imageContainer.appendChild(imagem);
      imageContainer.addEventListener("click", () => {
        fotoAmpliada.src = placa.imageData;
        fotoAmpliada.alt = `Foto ampliada da placa da turma ${placa.nomeTurma || "sem nome"}`;
        fotoDialog.showModal();
      });
    }

    const body = document.createElement("div");
    body.className = "placa-body";

    const titulo = document.createElement("h3");
    titulo.textContent = `Turma ${placa.nomeTurma || "Sem Nome"}`;

    const ano = document.createElement("p");
    ano.textContent = `Ano/Semestre: ${placa.anoSemestre}`;

    const cursoP = document.createElement("p");
    cursoP.textContent = `Curso: ${placa.curso || placa.nomeTurma || "Não informado"}`;

    const presidenteP = document.createElement("p");
    presidenteP.textContent = `Presidente: ${placa.presidente || "Não informado"}`;

    const reitorP = document.createElement("p");
    reitorP.textContent = `Reitor/a: ${placa.reitor}`;

    const diretorP = document.createElement("p");
    diretorP.textContent = `Diretor/a do campus: ${placa.diretorCampus}`;

    const coordenadorP = document.createElement("p");
    coordenadorP.textContent = `Coordenador/a: ${placa.coordenador}`;

    const paraninfoP = document.createElement("p");
    paraninfoP.textContent = `Paraninfo/a: ${placa.paraninfo}`;

    const patronoP = document.createElement("p");
    patronoP.textContent = `Patrono ou Patronesse: ${placa.patrono}`;

    const mestreAmigoP = document.createElement("p");
    mestreAmigoP.textContent = `Mestre Amigo: ${placa.mestreAmigo}`;

    const oradoraP = document.createElement("p");
    oradoraP.textContent = `Oradora: ${placa.oradora}`;

    const juramentistaP = document.createElement("p");
    juramentistaP.textContent = `Juramentista: ${placa.juramentista}`;

    const professoresSection = criarListaRecolhivel(
      "Professores/as Homenageados/as",
      placa.professoresHomenageados
    );
    const comissaoSection = criarListaRecolhivel(
      "Comissão de Formatura",
      placa.comissaoFormatura
    );
    const formandosSection = criarListaRecolhivel("Formandos", placa.formandos);

    if (usuarioAutenticado) {
      const actions = document.createElement("div");
      actions.className = "card-actions";

      const editButton = document.createElement("button");
      editButton.className = "card-button edit";
      editButton.textContent = "Editar";
      editButton.type = "button";
      editButton.addEventListener("click", () => editarPlaca(placa.id));

      const deleteButton = document.createElement("button");
      deleteButton.className = "card-button delete";
      deleteButton.textContent = "Remover";
      deleteButton.type = "button";
      deleteButton.addEventListener("click", () => removerPlaca(placa.id));

      actions.appendChild(editButton);
      actions.appendChild(deleteButton);
      body.appendChild(actions);
    }

    body.appendChild(titulo);
    body.appendChild(ano);
    body.appendChild(cursoP);
    body.appendChild(presidenteP);
    body.appendChild(reitorP);
    body.appendChild(diretorP);
    body.appendChild(coordenadorP);
    body.appendChild(paraninfoP);
    body.appendChild(patronoP);
    body.appendChild(mestreAmigoP);
    body.appendChild(oradoraP);
    body.appendChild(juramentistaP);
    body.appendChild(professoresSection);
    body.appendChild(comissaoSection);
    body.appendChild(formandosSection);
    card.appendChild(imageContainer);
    card.appendChild(body);
    mural.appendChild(card);
  });

  atualizarPlacasCount(placasVisiveis.length);
}

function editarPlaca(id) {
  window.location.href = `home.html?editId=${encodeURIComponent(id)}`;
}

async function removerPlaca(id) {
  const placa = placas.find((item) => item.id === id);
  if (!placa) return;

  const confirmado = confirm(`Deseja remover a placa da turma ${placa.nomeTurma} (${placa.anoSemestre})?`);
  if (!confirmado) return;

  try {
    await deleteDoc(doc(db, PLACAS_COLLECTION, id));
    if (placa.imageData?.startsWith("https://firebasestorage.googleapis.com/")) {
      try {
        await deleteObject(storageRef(storage, placa.imageData));
      } catch (storageError) {
        console.warn("A placa foi removida, mas a imagem não pôde ser excluída do Storage:", storageError);
      }
    }
  } catch (error) {
    console.error("Erro ao remover placa do Firestore:", error);
    alert("Não foi possível remover a placa no momento.");
  }
}

function carregarPlacas() {
  const q = query(collection(db, PLACAS_COLLECTION), orderBy("updatedAt", "desc"));
  onSnapshot(
    q,
    (snapshot) => {
      placas = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
      renderizarMural();
    },
    (error) => {
      console.error("Erro ao carregar placas do Firestore:", error);
      placas = [];
      renderizarMural();
    }
  );
}

if (filtrosPlacas) {
  filtrosPlacas.addEventListener("submit", (event) => event.preventDefault());
  buscaPlaca?.addEventListener("input", renderizarMural);
  filtroCurso?.addEventListener("change", renderizarMural);
  filtroAno?.addEventListener("change", renderizarMural);
  limparFiltros?.addEventListener("click", () => {
    if (buscaPlaca) buscaPlaca.value = "";
    if (filtroCurso) filtroCurso.value = "";
    if (filtroAno) filtroAno.value = "";
    renderizarMural();
  });
}

onAuthStateChanged(auth, (user) => {
  usuarioAutenticado = isAdminUser(user);
  if (adicionarPlacaLink) {
    adicionarPlacaLink.hidden = !usuarioAutenticado;
  }
  renderizarMural();
});

carregarPlacas();
