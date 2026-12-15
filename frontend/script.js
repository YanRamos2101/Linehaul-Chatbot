// ====================================
// DADOS
// ====================================
function lerLocal(chave, padrao) {
    try {
        const valor = localStorage.getItem(chave);
        return valor ? JSON.parse(valor) : padrao;
    } catch {
        return padrao;
    }
}

let aguardandoObservacao = lerLocal("aguardandoObservacao", false);
let aguardandoNF = lerLocal("aguardandoNF", false);
let viagem = lerLocal("viagem", {});
let etapa = lerLocal("etapaCadastro", 0);
let statusEtapa = lerLocal("statusEtapa", 1);

// Foto da observação (etapa 8)
let fotoSelecionada = null;

const chat = document.getElementById("chat");

// ====================================
// AUTENTICAÇÃO
// ====================================
async function obterLocalizacao() {
    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            (posicao) => {
                resolve({
                    latitude: posicao.coords.latitude,
                    longitude: posicao.coords.longitude
                });
            },
            (erro) => {
                reject(erro);
            },
            { enableHighAccuracy: true }
        );
    });
}

// ====================================
// CHAT
// ====================================
function bot(msg) {
    chat.innerHTML += `<div class="bot">${escaparHTML(msg)}</div>`;
    chat.scrollTop = chat.scrollHeight;
}

function user(msg) {
    chat.innerHTML += `<div class="user">${escaparHTML(msg)}</div>`;
    chat.scrollTop = chat.scrollHeight;
}

// MODAL
function abrirModal() {
    const etapaAtual = document.getElementById("btnEtapa").innerText;
    document.getElementById("textoConfirmacao").innerText =
        `Deseja registrar a etapa "${etapaAtual}"?`;
    document.getElementById("modalConfirmacao").classList.add("ativo");
}

function fecharModal() {
    document.getElementById("modalConfirmacao").classList.remove("ativo");
}

// ====================================
// CDD (OPÇÕES FIXAS)
// ====================================
const CDDS_VALIDOS = ["NIT", "PAV", "CTO", "CGR"];

function mostrarOpcoesCDD() {
    const botoes = CDDS_VALIDOS.map(
        (cdd) =>
            `<button class="opcao-cdd" onclick="selecionarCDD('${cdd}')">${cdd}</button>`
    ).join("");
    chat.innerHTML += `<div class="bot opcoes-cdd">${botoes}</div>`;
    chat.scrollTop = chat.scrollHeight;
}

function selecionarCDD(cdd) {
    user("📍 CDD: " + cdd);
    registrarCDD(cdd);
}

async function registrarCDD(cdd) {
    viagem.cdd = cdd;
    etapa = 4;
    salvarLocal();
    await criarViagemMongo();
    bot("✅ Viagem criada com CDD " + cdd + "!");
    bot("Agora utilize o botão da etapa.");
    document.getElementById("btnEtapa").style.display = "block";
    atualizarBotao();
    mostrarEtapaAtual();
}

// ====================================
// SALVAR
// ====================================
function salvarLocal() {
    localStorage.setItem("viagem", JSON.stringify(viagem));
    localStorage.setItem("statusEtapa", statusEtapa);
    localStorage.setItem("etapaCadastro", etapa);
}

const API_URL = "https://linehaul-chatbot.onrender.com";

// ====================================
// BOTÃO ETAPA
// ====================================
function atualizarBotao() {
    const botao = document.getElementById("btnEtapa");

    switch (statusEtapa) {
        case 1:
            botao.innerText = "INÍCIO CARREGAMENTO";
            break;
        case 2:
            botao.innerText = "FIM CARREGAMENTO";
            break;
        case 3:
            botao.innerText = "SAÍDA";
            break;
        case 4:
            botao.innerText = "CHEGADA";
            break;
        case 5:
            botao.innerText = "INÍCIO DESCARGA";
            break;
        case 6:
            botao.innerText = "FIM DESCARGA";
            break;
        case 7:
            botao.innerText = "FIM CONFERÊNCIA";
            break;
        case 8:
            botao.innerText = "INFORMAR OBSERVAÇÃO";
            break;
        case 9:
            botao.innerText = "RETORNO";
            break;
        default:
            botao.innerText = "VIAGEM FINALIZADA";
    }
}

// ====================================
// MOSTRAR ETAPA
// ====================================
function mostrarEtapaAtual() {
    switch (statusEtapa) {
        case 1:
            bot("📦 Próxima etapa: INÍCIO CARREGAMENTO");
            break;
        case 2:
            bot("📦 Próxima etapa: FIM CARREGAMENTO");
            break;
        case 3:
            bot("📦 Próxima etapa: SAÍDA");
            break;
        case 4:
            bot("📦 Próxima etapa: CHEGADA");
            break;
        case 5:
            bot("📦 Próxima etapa: INÍCIO DESCARGA");
            break;
        case 6:
            bot("📦 Próxima etapa: FIM DESCARGA");
            break;
        case 7:
            bot("📦 Próxima etapa: FIM CONFERÊNCIA");
            break;
        case 8:
            bot("📝 Aguardando observação da viagem");
            break;
        case 9:
            bot("📦 Próxima etapa: RETORNO");
            break;
        default:
            bot("✅ Viagem finalizada.");
    }
}

// ====================================
// OBSERVAÇÃO
// ====================================
async function finalizarObservacao() {
    const texto = document.getElementById("userInput").value;
    viagem.observacao = texto.trim() || "Sem observações";

    if (fotoSelecionada) {
        viagem.foto = fotoSelecionada;
    }

    aguardandoObservacao = false;
    localStorage.setItem("aguardandoObservacao", false);
    statusEtapa = 9;
    viagem.statusEtapa = 9;
    salvarLocal();
    await atualizarMongo();

    document.getElementById("btnFoto").style.display = "none";
    document.getElementById("previewFoto").style.display = "none";
    document.getElementById("btnConfirmarObservacao").style.display = "none";
    document.getElementById("userInput").value = "";
    fotoSelecionada = null;

    bot("✅ Observação registrada.");
    atualizarBotao();
    mostrarEtapaAtual();
}

function confirmarObservacao() {
    finalizarObservacao();
}

// ====================================
// ENVIO
// ====================================
async function sendMessage() {
    let texto = document.getElementById("userInput").value;

    // Etapa de observação: finaliza texto + foto juntos, mesmo sem texto
    if (aguardandoObservacao) {
        await finalizarObservacao();
        return;
    }

    if (texto.trim() === "") {
        switch (etapa) {
            case 0:
                bot("⚠️ Informe o motorista.");
                break;
            case 1:
                bot("⚠️ Informe a placa.");
                break;
            case 2:
                bot("⚠️ Informe o CDD.");
                break;
            case 3:
                bot("⚠️ Informe a NF.");
                break;
            default:
                bot("⚠️ Digite uma informação.");
        }
        return;
    }

    user(texto);
    document.getElementById("userInput").value = "";

    if (aguardandoNF) {
        viagem.nf = texto.trim();
        aguardandoNF = false;
        localStorage.setItem("aguardandoNF", false);
        statusEtapa = 3;
        viagem.statusEtapa = 3;
        salvarLocal();
        await atualizarMongo();
        bot("✅ NF registrada: " + viagem.nf);
        atualizarBotao();
        mostrarEtapaAtual();
        return;
    }

    processar(texto);
}

// ====================================
// CADASTRO
// ====================================
async function processar(texto) {
    switch (etapa) {
        case 0:
            viagem.motorista = texto.trim();
            etapa++;
            salvarLocal();
            bot("🚚 Informe a placa:");
            break;
        case 1:
            viagem.placa = texto.trim().toUpperCase();
            etapa++;
            salvarLocal();
            bot("📍 Selecione o CDD:");
            mostrarOpcoesCDD();
            break;
        case 2:
            const cdd = texto.trim().toUpperCase();
            if (!CDDS_VALIDOS.includes(cdd)) {
                bot("⚠️ CDD inválido. Selecione uma das opções:");
                mostrarOpcoesCDD();
                break;
            }
            await registrarCDD(cdd);
            break;
    }
}

// ====================================
// ETAPAS
// ====================================
async function registrarEtapa() {
    let localizacao = null;

    try {
        localizacao = await obterLocalizacao();
    } catch (erro) {
        bot("⚠️ Localização indisponível. Etapa será registrada sem coordenadas.");
    }

    switch (statusEtapa) {
        case 1:
            viagem.InicioCarregamento = {
                dataHora: new Date().toLocaleString()
            };
            viagem.statusEtapa = 2;
            statusEtapa = 2;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Início Carregamento registrado");
            break;
        case 2:
            viagem.FimCarregamento = {
                dataHora: new Date().toLocaleString()
            };
            viagem.statusEtapa = 2;
            salvarLocal();
            await atualizarMongo();
            aguardandoNF = true;
            localStorage.setItem("aguardandoNF", true);
            bot("✅ Fim Carregamento registrado");
            bot("📦 Informe a NF para continuar:");
            return;
        case 3:
            viagem.Saida = {
                dataHora: new Date().toLocaleString(),
                latitude: localizacao ? localizacao.latitude : null,
                longitude: localizacao ? localizacao.longitude : null
            };
            statusEtapa = 4;
            viagem.statusEtapa = 4;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Saída registrada");
            break;
        case 4:
            viagem.Chegada = {
                dataHora: new Date().toLocaleString(),
                latitude: localizacao ? localizacao.latitude : null,
                longitude: localizacao ? localizacao.longitude : null
            };
            statusEtapa = 5;
            viagem.statusEtapa = 5;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Chegada registrada");
            break;
        case 5:
            viagem.InicioDescarga = {
                dataHora: new Date().toLocaleString()
            };
            statusEtapa = 6;
            viagem.statusEtapa = 6;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Início Descarga registrado");
            break;
        case 6:
            viagem.FimDescarga = {
                dataHora: new Date().toLocaleString()
            };
            statusEtapa = 7;
            viagem.statusEtapa = 7;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Fim Descarga registrada");
            break;
        case 7:
            viagem.FimConferencia = {
                dataHora: new Date().toLocaleString()
            };
            viagem.statusEtapa = 8;
            statusEtapa = 8;
            salvarLocal();
            await atualizarMongo();
            aguardandoObservacao = true;
            localStorage.setItem("aguardandoObservacao", true);
            bot("✅ Fim Conferência registrada");
            bot("📝 Alguma observação sobre a viagem?");
            // Mostra os botões de foto e confirmação
            document.getElementById("btnFoto").style.display = "block";
            document.getElementById("btnConfirmarObservacao").style.display = "block";
            return;
        case 9:
            viagem.Retorno = {
                dataHora: new Date().toLocaleString(),
                latitude: localizacao ? localizacao.latitude : null,
                longitude: localizacao ? localizacao.longitude : null
            };
            statusEtapa = 10;
            viagem.statusEtapa = 10;
            salvarLocal();
            await atualizarMongo();
            bot("✅ Retorno registrado");
            bot("✅ Viagem finalizada");
            novaViagem();
            return;
        default:
            bot("✅ Viagem já finalizada.");
    }

    if (statusEtapa < 9) {
        salvarLocal();
        atualizarBotao();
    }
}

async function buscarViagem(nf) {
    try {
        const resposta = await fetch(`${API_URL}/movimentos/nf/${nf}`);
        if (!resposta.ok) {
            return null;
        }
        return await resposta.json();
    } catch (erro) {
        console.error(erro);
        return null;
    }
}

function recuperarCadastro() {
    switch (etapa) {
        case 0:
            bot("🚚 Bem-vindo ao Fulfillment Linehaul");
            bot("👤 Informe o nome do motorista:");
            break;
        case 1:
            bot("✅ Motorista já informado");
            bot("🚚 Informe a placa:");
            break;
        case 2:
            bot("✅ Motorista já informado");
            bot("✅ Placa já informada");
            bot("📍 Informe o CDD:");
            break;
        case 3:
            bot("✅ Motorista já informado");
            bot("✅ Placa já informada");
            bot("✅ CDD já informado");
            bot("📦 Informe a NF:");
            break;
        default:
            document.getElementById("btnEtapa").style.display = "block";
            atualizarBotao();
            mostrarEtapaAtual();
    }
}

async function confirmarEtapa() {
    fecharModal();
    await registrarEtapa();
}

// ====================================
// INICIALIZAÇÃO
// ====================================
async function inicializarSistema() {
    if (viagem._id) {
        await recuperarViagemMongo();
    }

    if (etapa < 3) {
        document.getElementById("btnEtapa").style.display = "none";
        recuperarCadastro();
    } else {
        document.getElementById("btnEtapa").style.display = "block";
        bot("🚚 Viagem recuperada");
        bot("👤 Motorista: " + viagem.motorista);
        atualizarBotao();
        mostrarEtapaAtual();
    }

    if (aguardandoNF) {
        bot("📦 Informe a NF para continuar:");
    }

    // Se recarregou a página no meio da observação, reaparece os botões
    if (aguardandoObservacao) {
        bot("📝 Alguma observação sobre a viagem?");
        document.getElementById("btnFoto").style.display = "block";
        document.getElementById("btnConfirmarObservacao").style.display = "block";
    }
}

inicializarSistema();

// ====================================
// FOTO (etapa 8 - observação)
// Redimensiona para no máximo 800px e comprime em JPEG 70%
// para não estourar o limite de 16MB do MongoDB
// ====================================
document.getElementById("inputFoto").addEventListener("change", function (e) {
    const arquivo = e.target.files[0];
    if (!arquivo) return;

    const leitor = new FileReader();
    leitor.onload = function (ev) {
        const img = new Image();
        img.onload = function () {
            const canvas = document.createElement("canvas");
            const escala = Math.min(1, 800 / Math.max(img.width, img.height));
            canvas.width = Math.round(img.width * escala);
            canvas.height = Math.round(img.height * escala);
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            fotoSelecionada = canvas.toDataURL("image/jpeg", 0.7);

            const preview = document.getElementById("previewFoto");
            preview.src = fotoSelecionada;
            preview.style.display = "block";
        };
        img.src = ev.target.result;
    };
    leitor.readAsDataURL(arquivo);
});

// ====================================
// SALVAR NO MONGODB
// ====================================
async function criarViagemMongo() {
    try {
        const resposta = await fetch(`${API_URL}/movimentos`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(viagem)
        });

        const resultado = await resposta.json();

        if (resultado.sucesso && resultado.dados && resultado.dados._id) {
            viagem._id = resultado.dados._id;
            salvarLocal();
        } else {
            console.error("❌ Falha ao criar viagem", resultado);
            bot("⚠️ Não foi possível criar a viagem. Verifique a conexão.");
        }
    } catch (erro) {
        console.error("❌ Erro ao criar viagem", erro);
        bot("⚠️ Falha de conexão. A viagem pode não ter sido criada.");
    }
}

async function atualizarMongo() {
    try {
        if (!viagem._id) {
            console.error("❌ Viagem sem _id");
            return;
        }

        const resposta = await apiFetch(`${API_URL}/movimentos/${viagem._id}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(viagem)
        });

        let resultado = null;

        try {
            resultado = await resposta.json();
        } catch (e) {
            resultado = null;
        }

        // Viagem encerrada pelo servidor por inatividade
        if (
            resposta.status === 409 &&
            resultado &&
            resultado.dados &&
            resultado.dados.fechadaAutomaticamente
        ) {
            bot("⏱️ Esta viagem foi encerrada automaticamente após 6 horas sem movimentação.");
            bot("🚚 Iniciando uma nova viagem.");
            novaViagem();
            return;
        }

        if (!resposta.ok || !resultado || !resultado.sucesso) {
            console.error("❌ Falha ao salvar no servidor", resultado);
            bot("⚠️ Não foi possível salvar. Verifique a conexão.");
            return;
        }
    } catch (erro) {
        console.error("❌ Erro ao atualizar viagem", erro);
        bot("⚠️ Falha de conexão. A etapa pode não ter sido salva.");
    }
}

async function recuperarViagemMongo() {
    try {
        if (!viagem._id) {
            return null;
        }

        const resposta = await fetch(`${API_URL}/movimentos/${viagem._id}`);
        if (!resposta.ok) {
            return null;
        }

        const dados = await resposta.json();
        viagem = dados;

        if (viagem.statusEtapa) {
            statusEtapa = viagem.statusEtapa;
        }

        if (viagem.motorista && viagem.placa && viagem.cdd) {
            etapa = 4;
        }

        if (viagem.FimCarregamento && !viagem.nf) {
            aguardandoNF = true;
            localStorage.setItem("aguardandoNF", true);
        } else {
            aguardandoNF = false;
            localStorage.setItem("aguardandoNF", false);
        }

        if (viagem.statusEtapa === 8 && !viagem.observacao) {
            aguardandoObservacao = true;
            localStorage.setItem("aguardandoObservacao", true);
        } else {
            aguardandoObservacao = false;
            localStorage.setItem("aguardandoObservacao", false);
        }

        salvarLocal();
        return viagem;
    } catch (erro) {
        console.error("❌ Erro ao recuperar viagem", erro);
        return null;
    }
}

function novaViagem() {
    localStorage.clear();
    viagem = {};
    etapa = 0;
    statusEtapa = 1;
    fotoSelecionada = null;
    chat.innerHTML = "";
    document.getElementById("userInput").value = "";
    document.getElementById("btnEtapa").style.display = "none";
    document.getElementById("btnFoto").style.display = "none";
    document.getElementById("previewFoto").style.display = "none";
    document.getElementById("btnConfirmarObservacao").style.display = "none";
    bot("🚚 Bem-vindo ao Fulfillment Linehaul");
    bot("👤 Informe o nome do motorista");
}