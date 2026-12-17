// ====================================
// CONSULTA DE VIAGENS
// ====================================

const API_URL = location.protocol === "file:"
    ? "http://127.0.0.1:3000"
    : "";

let detalheAberto = null;

// Guarda a ultima query usada na listagem,
// para o Exportar Excel respeitar o mesmo filtro
let ultimaQueryViagens = "";

// ====================================
// FILTROS
// ====================================
function montarPeriodoViagens() {
    const partes = [];

    const de = document.getElementById("vDe").value;
    const ate = document.getElementById("vAte").value;

    if (de) partes.push("de=" + encodeURIComponent(de));
    if (ate) partes.push("ate=" + encodeURIComponent(ate));

    return partes;
}

function periodoValido() {
    const de = document.getElementById("vDe").value;
    const ate = document.getElementById("vAte").value;

    if (de && ate && de > ate) {
        alert("A data inicial não pode ser maior que a data final.");
        return false;
    }

    return true;
}

// ====================================
// CONSULTA
// ====================================
async function pedirViagens(campo, valor, periodo) {
    const partes = periodo.slice();

    if (campo) {
        partes.push(campo + "=" + encodeURIComponent(valor));
    }

    const query = partes.length ? "?" + partes.join("&") : "";

    try {
        const resposta = await fetch(`${API_URL}/consultas` + query);

        if (resposta.status === 401) {
            return { ok: false, erro: "Sessão expirada. Faça login novamente." };
        }

        if (resposta.status === 403) {
            return { ok: false, erro: "Sua sessão não tem permissão para consultar viagens." };
        }

        if (!resposta.ok) {
            return { ok: false, erro: "Não foi possível consultar as viagens." };
        }

        const dados = await resposta.json();

        if (!Array.isArray(dados)) {
            return { ok: false, erro: "Resposta inesperada do servidor." };
        }

        return { ok: true, lista: dados, query: query.replace(/^\?/, "") };
    } catch (erro) {
        console.error(erro);
        return { ok: false, erro: "Falha de conexão ao consultar viagens." };
    }
}

async function consultar() {
    if (!periodoValido()) return;

    const busca = document.getElementById("vBusca").value.trim();
    const periodo = montarPeriodoViagens();

    if (!busca && !periodo.length) {
        alert("Informe um valor de busca ou um período.");
        return;
    }

    let resultado;

    if (!busca) {
        // Só período
        resultado = await pedirViagens(null, null, periodo);
    } else {
        // Mesmo comportamento de antes: NF, depois placa, depois motorista
        resultado = await pedirViagens("nf", busca, periodo);

        if (resultado.ok && !resultado.lista.length) {
            resultado = await pedirViagens("placa", busca, periodo);
        }

        if (resultado.ok && !resultado.lista.length) {
            resultado = await pedirViagens("motorista", busca, periodo);
        }
    }

    if (!resultado.ok) {
        mostrarErro(resultado.erro);
        return;
    }

    ultimaQueryViagens = resultado.query;

    mostrarResultados(resultado.lista);
}

async function carregarViagens() {
    const resultado = await pedirViagens(null, null, []);

    if (!resultado.ok) {
        mostrarErro(resultado.erro);
        return;
    }

    ultimaQueryViagens = "";

    mostrarResultados(resultado.lista);
}

function limparFiltrosViagens() {
    document.getElementById("vBusca").value = "";
    document.getElementById("vDe").value = "";
    document.getElementById("vAte").value = "";

    carregarViagens();
}

// ====================================
// EXPORTAÇÃO
// ====================================
async function exportarExcel() {
    if (!periodoValido()) return;

    const botao = document.getElementById("btnExportarViagens");
    const textoOriginal = botao.textContent;

    botao.disabled = true;
    botao.textContent = "Gerando...";

    try {
        const sufixo = ultimaQueryViagens ? "?" + ultimaQueryViagens : "";

        const resposta = await fetch(`${API_URL}/exportar` + sufixo);

        if (!resposta.ok) {
            alert("Erro ao exportar. Verifique se sua sessão permite exportação.");
            return;
        }

        const blob = await resposta.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        const hoje = new Date().toISOString().slice(0, 10);

        link.href = url;
        link.download = "viagens-" + hoje + ".xlsx";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } catch (erro) {
        console.error("Erro ao exportar:", erro);
        alert("Falha de conexão ao exportar.");
    } finally {
        botao.disabled = false;
        botao.textContent = textoOriginal;
    }
}

// ====================================
// LISTAGEM
// ====================================
function obterStatusTexto(status) {
    const statusMap = {
        1: "Início Carregamento",
        2: "Aguardando NF",
        3: "Saída",
        4: "Em Trânsito",
        5: "Chegada",
        6: "Início Descarga",
        7: "Fim Descarga",
        8: "Fim Conferência",
        9: "Retornando",
        10: "Finalizada"
    };

    return statusMap[status] || "Desconhecido";
}

function mostrarErro(mensagem) {
    const resultado = document.getElementById("resultado");
    const resumo = document.getElementById("resumoViagens");

    resultado.innerHTML = "<p class='vazio'>" + escaparHTML(mensagem) + "</p>";
    resumo.textContent = "";
}

function mostrarResultados(viagens) {
    const resultado = document.getElementById("resultado");
    const resumo = document.getElementById("resumoViagens");

    resultado.innerHTML = "";
    resumo.textContent = "";
    detalheAberto = null;

    if (!viagens.length) {
        resultado.innerHTML = "<p class='vazio'>Nenhuma viagem encontrada.</p>";
        return;
    }

    let texto = viagens.length + " viagem(ns) encontrada(s)";

    const de = document.getElementById("vDe").value;
    const ate = document.getElementById("vAte").value;

    if (de || ate) {
        texto += " · período: " + (de || "início") + " a " + (ate || "hoje");
    }

    resumo.textContent = texto;

    viagens.forEach(function (viagem) {
        const id = escaparHTML(viagem._id);

        resultado.innerHTML += `
            <div class="resultado-card">
                <p><b>Motorista:</b> ${escaparHTML(viagem.motorista || "-")}</p>
                <p><b>Placa:</b> ${escaparHTML(viagem.placa || "-")}</p>
                <p><b>CDD:</b> ${escaparHTML(viagem.cdd || "-")}</p>
                <p><b>NF:</b> ${escaparHTML(viagem.nf || "-")}</p>
                <p><b>Status:</b> ${obterStatusTexto(viagem.statusEtapa)}</p>
                ${viagem.ehRecarga ? '<p class="recarga-badge">🔁 Recarga</p>' : ''}

                <button onclick="verDetalhes('${id}')">
                    Ver Detalhes
                </button>

                <div id="detalhes-${id}" class="detalhes-card"></div>
            </div>
        `;
    });
}

async function verDetalhes(id) {
    const container = document.getElementById(`detalhes-${id}`);

    if (!container) return;

    if (detalheAberto && detalheAberto !== container) {
        detalheAberto.classList.remove("aberto");

        const anterior = detalheAberto;

        setTimeout(function () {
            anterior.innerHTML = "";
        }, 400);
    }

    if (container === detalheAberto) {
        container.classList.remove("aberto");

        setTimeout(function () {
            container.innerHTML = "";
        }, 400);

        detalheAberto = null;
        return;
    }

    try {
        const resposta = await fetch(`${API_URL}/movimentos/${id}`);

        if (!resposta.ok) {
            container.innerHTML = "<p class='vazio'>Não foi possível carregar os detalhes.</p>";
            container.classList.add("aberto");
            detalheAberto = container;
            return;
        }

        const viagem = await resposta.json();

        container.innerHTML = `
            <p>✅ Início Carregamento:
            ${escaparHTML(viagem.InicioCarregamento?.dataHora || "-")}</p>

            <p>✅ Fim Carregamento:
            ${escaparHTML(viagem.FimCarregamento?.dataHora || "-")}</p>

            <p>✅ Saída:
            ${escaparHTML(viagem.Saida?.dataHora || "-")}</p>

            <p>✅ Chegada:
            ${escaparHTML(viagem.Chegada?.dataHora || "-")}</p>

            <p>✅ Início Descarga:
            ${escaparHTML(viagem.InicioDescarga?.dataHora || "-")}</p>

            <p>✅ Fim Descarga:
            ${escaparHTML(viagem.FimDescarga?.dataHora || "-")}</p>

            <p>✅ Fim Conferência:
            ${escaparHTML(viagem.FimConferencia?.dataHora || "-")}</p>

            <p>✅ Retorno:
            ${escaparHTML(viagem.Retorno?.dataHora || "-")}</p>

            <p>
            <b>Observação:</b>
            ${escaparHTML(viagem.observacao || "Sem observações")}
            </p>

            ${viagem.foto
                ? `<p><b>📷 Foto do produto:</b></p>
                   <img src="${viagem.foto}" style="max-width:200px; border-radius:8px" alt="Foto do produto">`
                : ""}
        `;

        container.classList.add("aberto");
        detalheAberto = container;
    } catch (erro) {
        console.error(erro);
        container.innerHTML = "<p class='vazio'>Falha de conexão ao carregar detalhes.</p>";
        container.classList.add("aberto");
        detalheAberto = container;
    }
}

// ====================================
// INICIALIZAÇÃO
// ====================================
function iniciarConsultaViagens() {
    document.getElementById("btnBuscarViagens")
        .addEventListener("click", consultar);

    document.getElementById("btnExportarViagens")
        .addEventListener("click", exportarExcel);

    document.getElementById("btnLimparViagens")
        .addEventListener("click", limparFiltrosViagens);

    ["vBusca", "vDe", "vAte"].forEach(function (id) {
        document.getElementById(id).addEventListener("keydown", function (evento) {
            if (evento.key === "Enter") consultar();
        });
    });

    carregarViagens();
}

document.addEventListener("DOMContentLoaded", iniciarConsultaViagens);