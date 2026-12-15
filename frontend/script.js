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

// Trava de criacao: impede clique duplo no CDD
let criandoViagem = false;

// Trava de exclusao: impede dois DELETE simultaneos
let excluindo = false;

const chat = document.getElementById("chat");

const API_URL = location.protocol === "file:"
    ? "http://127.0.0.1:3000"
    : "";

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

// ====================================
// VALIDACAO DO NOME DO MOTORISTA
// ====================================
function nomeMotoristaValido(texto) {
    const nome = String(texto || "").trim();

    if (nome.length < 3) return false;

    if (/\d/.test(nome)) return false;

    if (!/^[A-Za-zÀ-ÖØ-öø-ÿ'´`^~\s.-]+$/.test(nome)) return false;

    const letras = nome.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || [];

    if (letras.length < 3) return false;

    return true;
}

// ====================================
// VALIDACAO DA NF
// ====================================
function nfValida(texto) {
    const nf = String(texto || "").trim();

    return /^[A-Za-z0-9.\-\/]{1,30}$/.test(nf);
}

// ====================================
// TRAVA DO BOTAO DE ETAPA
// ====================================
function travarBotaoEtapa() {
    const btn = document.getElementById("btnEtapa");

    if (!btn) return;

    btn.disabled = true;
    btn.classList.add("btn-etapa-travado");
}

function liberarBotaoEtapa() {
    const btn = document.getElementById("btnEtapa");

    if (!btn) return;

    btn.disabled = false;
    btn.classList.remove("btn-etapa-travado");
}

// ====================================
// AUTENTICACAO / LOCALIZACAO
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
// MODAL DE ETAPA
// ====================================
function abrirModal() {
    if (aguardandoNF) {
        bot("📦 Informe a NF antes de avançar a etapa.");
        document.getElementById("userInput").focus();
        return;
    }

    const etapaAtual = document.getElementById("btnEtapa").innerText;

    document.getElementById("textoConfirmacao").innerText =
        `Deseja registrar a etapa "${etapaAtual}"?`;

    document.getElementById("modalConfirmacao").classList.add("ativo");
}

function fecharModal() {
    document.getElementById("modalConfirmacao").classList.remove("ativo");
}

// ====================================
// EXCLUSAO DE VIAGEM
// Ate a Saida ser registrada (statusEtapa < 4) a viagem pode ser
// excluida. Depois disso o botao desaparece da tela.
// ====================================
const ETAPA_MAXIMA_EXCLUSAO = 4;

function podeExcluirViagem() {
    return statusEtapa < ETAPA_MAXIMA_EXCLUSAO;
}

function atualizarVisibilidadeExclusao() {
    const btn = document.getElementById("btnExcluir");

    if (!btn) return;

    btn.style.display = podeExcluirViagem() ? "block" : "none";
}

function abrirExclusao() {
    if (!podeExcluirViagem()) {
        bot("⛔ A viagem já teve a saída registrada e não pode mais ser excluída.");
        return;
    }

    const temViagem = !!viagem._id;
    const temRascunho =
        !temViagem && (viagem.motorista || viagem.placa || viagem.cdd);

    if (!temViagem && !temRascunho) {
        bot("⚠️ Nenhuma viagem para excluir.");
        return;
    }

    const linhas = [];

    if (temViagem) {
        linhas.push("Motorista: " + (viagem.motorista || "-"));
        linhas.push("Placa: " + (viagem.placa || "-"));
        linhas.push("CDD: " + (viagem.cdd || "-"));
        linhas.push("NF: " + (viagem.nf || "não informada"));
        linhas.push("Etapa: " + statusEtapa + " de 10");
    } else {
        linhas.push("Cadastro ainda não enviado ao servidor.");
        linhas.push("Motorista: " + (viagem.motorista || "-"));
        linhas.push("Placa: " + (viagem.placa || "-"));
        linhas.push("CDD: " + (viagem.cdd || "-"));
    }

    document.getElementById("textoExclusao").innerHTML =
        linhas.map(function (linha) {
            return escaparHTML(linha);
        }).join("<br>") +
        "<br><br>Digite <strong>EXCLUIR</strong> para confirmar.";

    document.getElementById("confirmacaoExclusao").value = "";
    document.getElementById("modalExclusao").classList.add("ativo");
    document.getElementById("confirmacaoExclusao").focus();
}

function fecharExclusao() {
    document.getElementById("modalExclusao").classList.remove("ativo");
    document.getElementById("confirmacaoExclusao").value = "";
}

async function confirmarExclusao() {
    if (excluindo) return;

    if (!podeExcluirViagem()) {
        fecharExclusao();
        bot("⛔ A viagem já teve a saída registrada e não pode mais ser excluída.");
        return;
    }

    const campo = document.getElementById("confirmacaoExclusao");
    const digitado = campo.value.trim().toUpperCase();

    if (digitado !== "EXCLUIR") {
        bot("⚠️ Digite EXCLUIR para confirmar a exclusão.");
        campo.value = "";
        campo.focus();
        return;
    }

    // Rascunho que nunca chegou ao servidor: basta limpar o celular
    if (!viagem._id) {
        fecharExclusao();
        bot("🗑️ Cadastro descartado.");
        novaViagem();
        return;
    }

    excluindo = true;

    try {
        const resposta = await apiFetch(
            `${API_URL}/movimentos/${viagem._id}`,
            { method: "DELETE" }
        );

        let resultado = null;

        try {
            resultado = await resposta.json();
        } catch (e) {
            resultado = null;
        }

        if (resposta.status === 404) {
            fecharExclusao();
            bot("🗑️ Essa viagem já não existia no servidor.");
            novaViagem();
            return;
        }

        if (resposta.status === 403) {
            fecharExclusao();
            bot("⛔ " + ((resultado && resultado.erro) ||
                "A viagem já teve a saída registrada e não pode mais ser excluída."));
            return;
        }

        if (!resposta.ok || !resultado || !resultado.sucesso) {
            fecharExclusao();
            console.error("❌ Falha ao excluir viagem", resultado);
            bot("⚠️ Não foi possível excluir. Verifique a conexão.");
            return;
        }

        fecharExclusao();
        bot("🗑️ Viagem excluída.");
        novaViagem();
    } catch (erro) {
        fecharExclusao();
        console.error("❌ Erro ao excluir viagem", erro);
        bot("⚠️ Falha de conexão. A viagem pode não ter sido excluída.");
    } finally {
        excluindo = false;
    }
}

// ====================================
// CDD (OPCOES FIXAS)
// ====================================
const CDDS_VALIDOS = ["NIT", "PAV", "CTO", "CGR"];

function mostrarOpcoesCDD() {
    const botoes = CDDS_VALIDOS.map(
        (cdd) =>
            `<button class="opcao-cdd" type="button" onclick="selecionarCDD('${cdd}', this)">${cdd}</button>`
    ).join("");

    chat.innerHTML += `<div class="bot opcoes-cdd">${botoes}</div>`;
    chat.scrollTop = chat.scrollHeight;
}

function desativarOpcoesCDD() {
    document.querySelectorAll(".opcao-cdd").forEach(function (opcao) {
        opcao.disabled = true;
        opcao.classList.add("opcao-desativada");
    });
}

function reativarOpcoesCDD() {
    document.querySelectorAll(".opcao-cdd").forEach(function (opcao) {
        opcao.disabled = false;
        opcao.classList.remove("opcao-desativada");
    });
}

async function selecionarCDD(cdd, elemento) {
    if (criandoViagem || viagem._id) return;

    desativarOpcoesCDD();

    if (elemento) {
        elemento.classList.add("opcao-escolhida");
    }

    user("📍 CDD: " + cdd);

    await registrarCDD(cdd);
}

async function registrarCDD(cdd) {
    if (viagem._id) {
        console.warn("⛔ Viagem ja criada, ignorando segundo CDD");
        return;
    }

    viagem.cdd = cdd;
    etapa = 4;
    salvarLocal();

    await criarViagemMongo();

    if (!viagem._id) {
        reativarOpcoesCDD();
        return;
    }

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

// ====================================
// BOTAO ETAPA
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

    // Ponto unico de sincronizacao: o botao de excluir acompanha a etapa
    atualizarVisibilidadeExclusao();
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
// OBSERVACAO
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
    const campo = document.getElementById("userInput");
    let texto = campo.value;

    if (aguardandoObservacao) {
        await finalizarObservacao();
        return;
    }

    if (aguardandoNF) {
        const nf = texto.trim();

        if (!nf) {
            bot("📦 Informe a NF para continuar.");
            return;
        }

        if (!nfValida(nf)) {
            bot("⚠️ NF inválida. Use apenas letras, números, ponto, barra ou hífen.");
            campo.value = "";
            campo.focus();
            return;
        }

        user(nf);
        campo.value = "";

        viagem.nf = nf;
        aguardandoNF = false;
        localStorage.setItem("aguardandoNF", false);

        statusEtapa = 3;
        viagem.statusEtapa = 3;
        salvarLocal();

        await atualizarMongo();

        liberarBotaoEtapa();

        bot("✅ NF registrada: " + viagem.nf);

        atualizarBotao();
        mostrarEtapaAtual();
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
    campo.value = "";

    processar(texto);
}

// ====================================
// CADASTRO
// ====================================
async function processar(texto) {
    switch (etapa) {
        case 0: {
            if (!nomeMotoristaValido(texto)) {
                bot("⚠️ Informe o nome do motorista, sem números.");
                document.getElementById("userInput").focus();
                return;
            }

            viagem.motorista = texto.trim().replace(/\s+/g, " ");
            etapa++;
            salvarLocal();
            bot("🚚 Informe a placa:");
            break;
        }

        case 1: {
            viagem.placa = texto.trim().toUpperCase();
            etapa++;
            salvarLocal();
            bot("📍 Selecione o CDD:");
            mostrarOpcoesCDD();
            break;
        }

        case 2: {
            const cdd = texto.trim().toUpperCase();

            if (!CDDS_VALIDOS.includes(cdd)) {
                bot("⚠️ CDD inválido. Selecione uma das opções:");
                mostrarOpcoesCDD();
                break;
            }

            if (viagem._id) {
                console.warn("⛔ Viagem ja criada");
                break;
            }

            await registrarCDD(cdd);
            break;
        }

        default:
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

            travarBotaoEtapa();
            document.getElementById("userInput").focus();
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

async function confirmarEtapa() {
    fecharModal();
    await registrarEtapa();
}

// ====================================
// RECUPERAR CADASTRO
// ====================================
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
            mostrarOpcoesCDD();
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

// ====================================
// INICIALIZACAO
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
        travarBotaoEtapa();
        document.getElementById("userInput").focus();
    }

    if (aguardandoObservacao) {
        bot("📝 Alguma observação sobre a viagem?");
        document.getElementById("btnFoto").style.display = "block";
        document.getElementById("btnConfirmarObservacao").style.display = "block";
    }

    // Garante o estado correto do botao ao abrir a tela
    atualizarVisibilidadeExclusao();
}

inicializarSistema();

// ====================================
// FOTO (etapa 8 - observacao)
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
// MONGODB
// ====================================
async function criarViagemMongo() {
    if (viagem._id) {
        console.warn("⛔ Viagem ja criada, ignorando chamada duplicada");
        return;
    }

    if (criandoViagem) {
        console.warn("⛔ Criacao em andamento, ignorando clique repetido");
        return;
    }

    criandoViagem = true;

    try {
        const resposta = await apiFetch(`${API_URL}/movimentos`, {
            method: "POST",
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

        if (resposta.status === 409 && resultado && resultado.dados && resultado.dados._id) {
            viagem._id = resultado.dados._id;
            salvarLocal();
            console.warn("⛔ Duplicidade bloqueada pelo servidor, usando viagem existente");
            return;
        }

        if (resultado && resultado.sucesso && resultado.dados && resultado.dados._id) {
            viagem._id = resultado.dados._id;
            salvarLocal();
        } else {
            console.error("❌ Falha ao criar viagem", resultado);
            bot("⚠️ Não foi possível criar a viagem. Verifique a conexão.");
        }
    } catch (erro) {
        console.error("❌ Erro ao criar viagem", erro);
        bot("⚠️ Falha de conexão. A viagem pode não ter sido criada.");
    } finally {
        criandoViagem = false;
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

        if (
            resposta.status === 403 &&
            resultado &&
            resultado.dados &&
            resultado.dados.fechadaAutomaticamente
        ) {
            bot("⏱️ Esta viagem foi encerrada automaticamente após 6 horas sem movimentação.");
            bot("🚚 Iniciando uma nova viagem.");
            novaViagem();
            return;
        }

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

        const resposta = await apiFetch(`${API_URL}/movimentos/${viagem._id}`);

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

async function buscarViagem(nf) {
    try {
        const resposta = await apiFetch(`${API_URL}/movimentos/nf/${nf}`);

        if (!resposta.ok) {
            return null;
        }

        return await resposta.json();
    } catch (erro) {
        console.error(erro);
        return null;
    }
}

function novaViagem() {
    const operadorSalvo = localStorage.getItem("ultimoOperadorDescarga");

    localStorage.clear();

    if (operadorSalvo) {
        localStorage.setItem("ultimoOperadorDescarga", operadorSalvo);
    }

    viagem = {};
    etapa = 0;
    statusEtapa = 1;
    fotoSelecionada = null;
    aguardandoNF = false;
    aguardandoObservacao = false;
    criandoViagem = false;
    excluindo = false;

    chat.innerHTML = "";

    document.getElementById("userInput").value = "";
    document.getElementById("btnEtapa").style.display = "none";
    document.getElementById("btnFoto").style.display = "none";
    document.getElementById("previewFoto").style.display = "none";
    document.getElementById("btnConfirmarObservacao").style.display = "none";

    liberarBotaoEtapa();
    atualizarVisibilidadeExclusao();

    bot("🚚 Bem-vindo ao Fulfillment Linehaul");
    bot("👤 Informe o nome do motorista");
}