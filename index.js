import { auth, db, storage, isAdminUser } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js";
import {
  collection,
  getDocs,
  query,
  orderBy,
  updateDoc,
  doc,
  setDoc,
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js";
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  refFromURL,
} from "https://www.gstatic.com/firebasejs/9.23.0/firebase-storage.js";

const placaForm = document.getElementById("placaForm");
const placaIdField = document.getElementById("placaId");
const imagemArquivo = document.getElementById("imagemArquivo");
const imagemUrl = document.getElementById("imagemUrl");
const imagePreview = document.getElementById("imagePreview");
const anoSemestre = document.getElementById("anoSemestre");
const presidente = document.getElementById("presidente");
const reitor = document.getElementById("reitor");
const diretorCampus = document.getElementById("diretorCampus");
const coordenador = document.getElementById("coordenador");
const curso = document.getElementById("curso");
const nomeTurma = document.getElementById("nomeTurma");
const paraninfo = document.getElementById("paraninfo");
const patrono = document.getElementById("patrono");
const mestreAmigo = document.getElementById("mestreAmigo");
const professoresHomenageados = document.getElementById("professoresHomenageados");
const comissaoFormatura = document.getElementById("comissaoFormatura");
const oradora = document.getElementById("oradora");
const juramentista = document.getElementById("juramentista");
const formandos = document.getElementById("formandos");
const limparBotao = document.getElementById("limparBotao");
const migrarImagensBotao = document.getElementById("migrarImagensBotao");
const STORAGE_KEY = "muralPlacasData";
const PLACAS_COLLECTION = "placas";
const MAX_IMAGE_BYTES = 350 * 1024;
const MAX_IMAGE_DIMENSION = 1280;
const MIN_IMAGE_DIMENSION = 320;

let placas = [];
let currentImageData = "";
let currentImageBlob = null;
let currentImagePreviewUrl = "";
let isEditing = false;
let redirecionandoAcesso = false;

// Verificar autenticação
function verificarAutenticacao() {
  onAuthStateChanged(auth, async (user) => {
    if (redirecionandoAcesso) return;

    if (!user || !isAdminUser(user)) {
      redirecionandoAcesso = true;
      alert("Acesso administrativo restrito à conta autorizada com e-mail verificado.");
      if (user) await signOut(auth);
      window.location.href = "login.html?redirect=home.html";
      return;
    }

    await carregarPlacas();
    carregarEdicaoSeHouver();
  });
}

// Fazer logout
async function fazerLogout() {
  await signOut(auth);
  window.location.href = "login.html";
}

async function carregarBlobDeImagem(imageData) {
  const response = await fetch(imageData);
  if (!response.ok) throw new Error("Não foi possível ler a imagem antiga.");
  return response.blob();
}

async function enviarImagemParaStorage(blob, placaId) {
  const imageId = crypto.randomUUID();
  const imageRef = storageRef(storage, `placas/${placaId}/${imageId}.jpg`);
  await uploadBytes(imageRef, blob, { contentType: blob.type || "image/jpeg" });
  return { imageRef, url: await getDownloadURL(imageRef) };
}

async function prepararUrlDaImagem(imageData, imageBlob, placaId) {
  let blob = imageBlob;
  if (!blob && imageData?.startsWith("data:image/")) {
    blob = await carregarBlobDeImagem(imageData);
  }
  if (!blob) return { url: imageData || "", imageRef: null };
  return enviarImagemParaStorage(blob, placaId);
}

async function removerImagemDoStorage(imageUrl) {
  if (!imageUrl?.startsWith("https://firebasestorage.googleapis.com/")) return;
  try {
    await deleteObject(refFromURL(imageUrl));
  } catch (error) {
    console.warn("Não foi possível remover a imagem antiga do Storage:", error);
  }
}

async function migrarImagensAntigas() {
  const snapshot = await getDocs(collection(db, PLACAS_COLLECTION));
  const imagensAntigas = snapshot.docs.filter((placaDoc) =>
    placaDoc.data().imageData?.startsWith("data:image/")
  );

  if (imagensAntigas.length === 0) {
    alert("Não há imagens antigas para migrar.");
    return;
  }

  let migradas = 0;
  let falhas = 0;
  migrarImagensBotao.disabled = true;

  for (const [index, placaDoc] of imagensAntigas.entries()) {
    migrarImagensBotao.textContent = `Migrando ${index + 1}/${imagensAntigas.length}`;
    let uploadedImageRef = null;

    try {
      const blob = await carregarBlobDeImagem(placaDoc.data().imageData);
      const uploadedImage = await enviarImagemParaStorage(blob, placaDoc.id);
      uploadedImageRef = uploadedImage.imageRef;
      await updateDoc(doc(db, PLACAS_COLLECTION, placaDoc.id), {
        imageData: uploadedImage.url,
      });
      migradas += 1;
    } catch (error) {
      falhas += 1;
      if (uploadedImageRef) {
        try {
          await deleteObject(uploadedImageRef);
        } catch (cleanupError) {
          console.warn("Não foi possível limpar o arquivo de migração:", cleanupError);
        }
      }
      console.error(`Falha ao migrar a imagem da placa ${placaDoc.id}:`, error);
    }
  }

  migrarImagensBotao.disabled = false;
  migrarImagensBotao.textContent = "Migrar imagens antigas";
  alert(`Migração concluída: ${migradas} imagem(ns) migrada(s), ${falhas} falha(s).`);
  await carregarPlacas();
}

async function migrarLocalStorageParaFirestore() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;

  try {
    const dadosAntigos = JSON.parse(saved);
    if (!Array.isArray(dadosAntigos) || dadosAntigos.length === 0) {
      return;
    }

    for (const placa of dadosAntigos) {
      const placaRef = doc(collection(db, PLACAS_COLLECTION));
      const imagem = await prepararUrlDaImagem(placa.imageData, null, placaRef.id);
      const { id, ...placaSemId } = placa;
      await setDoc(placaRef, {
        ...placaSemId,
        imageData: imagem.url,
        updatedAt: placa.updatedAt || new Date().toISOString(),
      });
    }

    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error("Erro ao migrar dados antigos para o Firestore:", error);
  }
}

async function carregarPlacas() {
  try {
    const q = query(collection(db, PLACAS_COLLECTION), orderBy("updatedAt", "desc"));
    const snapshot = await getDocs(q);
    placas = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));

    if (placas.length === 0) {
      await migrarLocalStorageParaFirestore();
      const novoSnapshot = await getDocs(q);
      placas = novoSnapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    }
  } catch (error) {
    console.error("Erro ao carregar placas do Firestore:", error);
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        placas = JSON.parse(saved);
      } catch (parseError) {
        console.error("Erro ao ler dados antigos do localStorage:", parseError);
        placas = [];
      }
    } else {
      placas = [];
    }
  }
}

function atualizarPreviewImagem(source) {
  imagePreview.innerHTML = "";
  if (!source) {
    imagePreview.textContent = "Prévia da imagem";
    return;
  }

  const img = document.createElement("img");
  img.src = source;
  img.alt = "Prévia da placa";
  imagePreview.appendChild(img);
}

function liberarPreviewTemporaria() {
  if (currentImagePreviewUrl) {
    URL.revokeObjectURL(currentImagePreviewUrl);
    currentImagePreviewUrl = "";
  }
}

function canvasParaBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Não foi possível converter a imagem."));
      }
    }, "image/jpeg", quality);
  });
}

async function otimizarImagem(file) {
  const bitmap = await createImageBitmap(file);

  try {
    const escala = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
    let width = Math.round(bitmap.width * escala);
    let height = Math.round(bitmap.height * escala);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Seu navegador não conseguiu processar a imagem.");
    }

    while (Math.max(width, height) >= MIN_IMAGE_DIMENSION) {
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);

      for (const quality of [0.78, 0.68, 0.58, 0.48]) {
        const blob = await canvasParaBlob(canvas, quality);
        if (blob.size <= MAX_IMAGE_BYTES) {
          return blob;
        }
      }

      width = Math.round(width * 0.85);
      height = Math.round(height * 0.85);
    }

    throw new Error("A imagem continua muito grande após a compressão. Escolha uma imagem menor.");
  } finally {
    bitmap.close();
  }
}

function limparFormulario() {
  liberarPreviewTemporaria();
  placaIdField.value = "";
  imagemArquivo.value = "";
  imagemUrl.value = "";
  anoSemestre.value = "";
  presidente.value = "";
  reitor.value = "";
  diretorCampus.value = "";
  coordenador.value = "";
  curso.value = "";
  nomeTurma.value = "";
  paraninfo.value = "";
  patrono.value = "";
  mestreAmigo.value = "";
  professoresHomenageados.value = "";
  comissaoFormatura.value = "";
  oradora.value = "";
  juramentista.value = "";
  formandos.value = "";
  currentImageData = "";
  currentImageBlob = null;
  isEditing = false;
  atualizarPreviewImagem("");
  document.getElementById("salvarBotao").textContent = "Salvar placa";
}

function prepararEdicao(placa) {
  liberarPreviewTemporaria();
  placaIdField.value = placa.id;
  imagemArquivo.value = "";
  imagemUrl.value = placa.imageData || "";
  anoSemestre.value = placa.anoSemestre;
  presidente.value = placa.presidente || "";
  reitor.value = placa.reitor;
  diretorCampus.value = placa.diretorCampus;
  coordenador.value = placa.coordenador;
  curso.value = placa.curso || "";
  nomeTurma.value = placa.nomeTurma;
  paraninfo.value = placa.paraninfo;
  patrono.value = placa.patrono;
  mestreAmigo.value = placa.mestreAmigo;
  professoresHomenageados.value = placa.professoresHomenageados;
  comissaoFormatura.value = placa.comissaoFormatura;
  oradora.value = placa.oradora;
  juramentista.value = placa.juramentista;
  formandos.value = placa.formandos;
  currentImageData = placa.imageData || "";
  currentImageBlob = null;
  isEditing = true;
  atualizarPreviewImagem(currentImageData);
  document.getElementById("salvarBotao").textContent = "Atualizar placa";
}

function carregarEdicaoSeHouver() {
  const params = new URLSearchParams(window.location.search);
  const editId = params.get("editId");
  if (!editId) return;

  const placa = placas.find((item) => item.id === editId);
  if (!placa) return;

  prepararEdicao(placa);
}

imagemArquivo.addEventListener("change", async () => {
  const file = imagemArquivo.files[0];
  if (!file) {
    return;
  }

  if (!file.type.startsWith("image/")) {
    imagemArquivo.value = "";
    alert("Selecione um arquivo de imagem válido.");
    return;
  }

  try {
    const blob = await otimizarImagem(file);
    liberarPreviewTemporaria();
    currentImageBlob = blob;
    currentImageData = "";
    currentImagePreviewUrl = URL.createObjectURL(blob);
    imagemUrl.value = "";
    atualizarPreviewImagem(currentImagePreviewUrl);
  } catch (error) {
    imagemArquivo.value = "";
    console.error("Erro ao processar a imagem:", error);
    alert(error?.message || "Não foi possível processar a imagem selecionada.");
  }
});

imagemUrl.addEventListener("input", () => {
  const value = imagemUrl.value.trim();
  liberarPreviewTemporaria();
  currentImageBlob = null;
  if (!value) {
    currentImageData = "";
    atualizarPreviewImagem("");
    return;
  }

  currentImageData = value;
  atualizarPreviewImagem(currentImageData);
});

placaForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const anoSemestreValue = anoSemestre.value.trim();
  const presidenteValue = presidente.value.trim();
  const reitorValue = reitor.value.trim();
  const diretorCampusValue = diretorCampus.value.trim();
  const coordenadorValue = coordenador.value.trim();
  const cursoValue = curso.value.trim();
  const nomeTurmaValue = nomeTurma.value.trim();
  const paraninfoValue = paraninfo.value.trim();
  const patronoValue = patrono.value.trim();
  const mestreAmigoValue = mestreAmigo.value.trim();
  const professoresHomenageadosValue = professoresHomenageados.value.trim();
  const comissaoFormaturaValue = comissaoFormatura.value.trim();
  const oradoraValue = oradora.value.trim();
  const juramentistaValue = juramentista.value.trim();
  const formandosValue = formandos.value.trim();

  if (!anoSemestreValue || !presidenteValue || !reitorValue || !diretorCampusValue || !coordenadorValue || !cursoValue || !nomeTurmaValue || !paraninfoValue || !patronoValue || !mestreAmigoValue || !oradoraValue || !juramentistaValue || !formandosValue) {
    alert("Preencha todos os campos obrigatórios antes de salvar a placa.");
    return;
  }

  if (!currentImageBlob && !currentImageData) {
    const confirmNoImage = confirm("Nenhuma imagem foi selecionada. Deseja continuar sem imagem?");
    if (!confirmNoImage) return;
  }

  const placaDataId = placaIdField.value;
  const placaRef = isEditing && placaDataId
    ? doc(db, PLACAS_COLLECTION, placaDataId)
    : doc(collection(db, PLACAS_COLLECTION));
  const imagemAnterior = isEditing ? currentImageData : "";
  let uploadedImageRef = null;

  try {
    const imagem = await prepararUrlDaImagem(currentImageData, currentImageBlob, placaRef.id);
    uploadedImageRef = imagem.imageRef;

    const placaData = {
      imageData: imagem.url,
      anoSemestre: anoSemestreValue,
      presidente: presidenteValue,
      reitor: reitorValue,
      diretorCampus: diretorCampusValue,
      coordenador: coordenadorValue,
      curso: cursoValue,
      nomeTurma: nomeTurmaValue,
      paraninfo: paraninfoValue,
      patrono: patronoValue,
      mestreAmigo: mestreAmigoValue,
      professoresHomenageados: professoresHomenageadosValue,
      comissaoFormatura: comissaoFormaturaValue,
      oradora: oradoraValue,
      juramentista: juramentistaValue,
      formandos: formandosValue,
      updatedAt: new Date().toISOString(),
    };

    await setDoc(placaRef, placaData, { merge: isEditing });
    if (imagemAnterior && imagemAnterior !== imagem.url) {
      await removerImagemDoStorage(imagemAnterior);
    }

    const placaSalva = { id: placaRef.id, ...placaData };
    if (isEditing) {
      placas = placas.map((item) => (item.id === placaRef.id ? placaSalva : item));
    } else {
      placas = [placaSalva, ...placas];
    }

    limparFormulario();

    const params = new URLSearchParams(window.location.search);
    if (params.has("editId")) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch (error) {
    if (uploadedImageRef) {
      try {
        await deleteObject(uploadedImageRef);
      } catch (cleanupError) {
        console.warn("Não foi possível remover o upload incompleto:", cleanupError);
      }
    }
    console.error("Erro ao salvar placa no Firebase:", error);
    const codigoErro = error?.code || "desconhecido";
    const mensagensErro = {
      "permission-denied": "O Firebase negou a gravação. Verifique se as regras foram publicadas e se sua conta autorizada está autenticada e verificada.",
      "storage/unauthorized": "O Storage negou o envio. Verifique se as regras de Storage foram publicadas e se sua conta está autorizada.",
      "storage/quota-exceeded": "O limite de armazenamento do Firebase Storage foi atingido.",
      unauthenticated: "Sua sessão não está autenticada. Entre novamente e tente salvar.",
      "resource-exhausted": "O limite do Firestore foi atingido. Verifique os dados do registro.",
      "invalid-argument": "O Firebase recebeu dados inválidos. Confira os campos do registro.",
      unavailable: "O Firebase está temporariamente indisponível. Verifique a conexão e tente novamente.",
    };
    const mensagem = mensagensErro[codigoErro] || error?.message || "O Firestore recusou a gravação.";
    alert(`${mensagem}\n\nCódigo: ${codigoErro}\nDetalhe: ${error?.message || "Sem detalhes adicionais."}`);
  }
});

limparBotao.addEventListener("click", limparFormulario);

if (migrarImagensBotao) {
  migrarImagensBotao.addEventListener("click", async () => {
    if (!isAdminUser(auth.currentUser)) return;
    if (!confirm("Migrar imagens antigas do Firestore para o Firebase Storage?")) return;

    try {
      await migrarImagensAntigas();
    } catch (error) {
      console.error("Erro ao migrar imagens antigas:", error);
      alert("Não foi possível migrar as imagens. Verifique a configuração do Firebase Storage e tente novamente.");
    }
  });
}

verificarAutenticacao();

window.fazerLogout = fazerLogout;
