// ====================================
// CONSULTA DE DESCARGAS
// Prefixo D nas globais para nao colidir com consulta.js
// (API_URL, API_TOKEN, mostrarResultados, verDetalhes)
// ====================================

const DAPI_BASE = location.protocol === "file:" ? "http://127.0.0.1:3000" : "";

let detalheDescargaAberto = null;

// ====================================
// UTILITÁRIOS
// ====================================
function normalizarPlacaD(placa) {
    return String(placa || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}

function formatarDataD(valor) {
    if (!valor) return "-";
    return new Date(valor).toLocaleString("pt-BR");
}

function formatarDuracaoD(minutos) {
    if (minutos === null || minutos === undefined) return "-";

    const total = Number(minutos);

    if (total < 60) return total + " min";

    const h = Math.floor(total / 60);
    const m = total % 60;

    return m === 0 ? h + "h" : h + "h " + String(m).padStart(2, "0");
}

function statusTextoD(status) {
    return status === "finalizado" ? "Finalizado" : "Em andamento";
}

// ====================================
// FILTROS
// ====================================
function montarQueryDescargas() {
    const partes = [];

    const placa = normalizarPlacaD(document.getElementById("dPlaca").value);
    const operador = document.getElementById("dOperador").value.trim();
    const industria = document.getElementById("dIndustria").value.trim();
    const status = document.getElementById("dStatus").value;
    const de = document.getElementById("dDe").value;
    const ate = document.getElementById("dAte").value;

    if (placa) partes.push("placa=" + encodeURIComponent(placa));
    if (operador) partes.push("operador=" + encodeURIComponent(operador));
    if (industria) partes.push("industria=" + encodeURIComponent(industria));
    if (status) partes.push("status=" + encodeURIComponent(status));
    if (de) partes.push("de=" + encodeURIComponent(de));
    if (ate) partes.push("ate=" + encodeURIComponent(ate));

    return partes.length ? "?" + partes.join("&") : "";
}

// ====================================
// LISTAGEM
// ====================================
async function buscarDescargas() {
    const lista = document.getElementById("listaDescargas");
    const resumo = document.getElementById("resumoDescargas");

    lista.innerHTML = "<p class='vazio'>Carregando...</p>";
    resumo.textContent = "";

    try {
        const resposta = await fetch(DAPI_BASE + "/descargas" + montarQueryDescargas());
        const dados = await resposta.json();

        if (!Array.isArray(dados)) {
            lista.innerHTML = "<p class='vazio'>Erro ao consultar descargas.</p>";
            return;
        }

        renderizarDescargas(dados);
    } catch (erro) {
        console.error(erro);
        lista.innerHTML = "<p class='vazio'>Falha de conexão ao consultar descargas.</p>";
    }
}

function renderizarDescargas(descargas) {
    const lista = document.getElementById("listaDescargas");
    const resumo = document.getElementById("resumoDescargas");

    lista.innerHTML = "";
    detalheDescargaAberto = null;

    if (!descargas.length) {
        lista.innerHTML = "<p class='vazio'>Nenhuma descarga encontrada.</p>";
        resumo.textContent = "";
        return;
    }

    const abertas = descargas.filter(function (d) {
        return d.status === "em_andamento";
    }).length;

    const finalizadas = descargas.length - abertas;

    resumo.textContent =
        descargas.length + " descarga(s): " +
        finalizadas + " finalizada(s), " +
        abertas + " em andamento";

    descargas.forEach(function (d) {
        const id = escaparHTML(d._id);
        const aberto = d.status !== "finalizado";

        lista.innerHTML += `
            <div class="descarga-card">
                <div class="descarga-topo">
                    <span class="descarga-placa">${escaparHTML(d.placa || "-")}</span>
                    <span class="badge ${aberto ? "aberto" : "fechado"}">
                        ${statusTextoD(d.status)}
                    </span>
                </div>

                <p class="descarga-linha"><b>Indústria:</b> ${escaparHTML(d.industriaNome || "-")}</p>
                <p class="descarga-linha"><b>Operador:</b> ${escaparHTML(d.operadorNome || "-")}</p>
                <p class="descarga-linha"><b>Início:</b> ${formatarDataD(d.inicio)}</p>
                <p class="descarga-linha"><b>Duração:</b> ${formatarDuracaoD(d.duracaoMin)}</p>

                <button class="btn-ver" type="button" onclick="verDetalhesDescarga('${id}')">
                    Ver detalhes
                </button>

                <div id="det-${id}" class="descarga-detalhes"></div>
            </div>
        `;

        // Guarda o registro em memória para o painel de detalhes
        window["dadosDescarga_" + d._id] = d;
    });
}

function verDetalhesDescarga(id) {
    const container = document.getElementById("det-" + id);
    if (!container) return;

    if (detalheDescargaAberto && detalheDescargaAberto !== container) {
        detalheDescargaAberto.classList.remove("aberto");
        detalheDescargaAberto.innerHTML = "";
    }

    if (container === detalheDescargaAberto) {
        container.classList.remove("aberto");
        container.innerHTML = "";
        detalheDescargaAberto = null;
        return;
    }

    const d = window["dadosDescarga_" + id];
    if (!d) return;

    container.innerHTML = `
        <p><b>Início:</b> ${formatarDataD(d.inicio)}</p>
        <p><b>Fim:</b> ${formatarDataD(d.fim)}</p>
        <p><b>Duração:</b> ${formatarDuracaoD(d.duracaoMin)}</p>
        <p><b>Observação:</b> ${escaparHTML(d.observacao || "Sem observações")}</p>
        ${d.foto
            ? `<p><b>📷 Foto:</b></p><img src="${d.foto}" alt="Foto da descarga">`
            : ""}
    `;

    container.classList.add("aberto");
    detalheDescargaAberto = container;
}

// ====================================
// EXPORTAÇÃO
// ====================================
async function exportarDescargas() {
    const botao = document.getElementById("btnExportarDescargas");
    const textoOriginal = botao.textContent;

    botao.disabled = true;
    botao.textContent = "Gerando...";

    try {
        const resposta = await fetch(
            DAPI_BASE + "/descargas/export" + montarQueryDescargas(),
        );

        if (!resposta.ok) {
            alert("Erro ao exportar. Verifique o token e tente novamente.");
            return;
        }

        const blob = await resposta.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        const hoje = new Date().toISOString().slice(0, 10);

        link.href = url;
        link.download = "descargas-" + hoje + ".xlsx";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    } catch (erro) {
        console.error(erro);
        alert("Falha de conexão ao exportar.");
    } finally {
        botao.disabled = false;
        botao.textContent = textoOriginal;
    }
}

// ====================================
// ABAS
// ====================================
function configurarAbas() {
    const abas = document.querySelectorAll(".aba");

    abas.forEach(function (aba) {
        aba.addEventListener("click", function () {
            abas.forEach(function (a) {
                a.classList.remove("ativo");
            });

            aba.classList.add("ativo");

            const alvo = aba.dataset.aba;

            document.getElementById("abaViagens").hidden = alvo !== "viagens";
            document.getElementById("abaDescargas").hidden = alvo !== "descargas";

            if (alvo === "descargas" && !document.getElementById("listaDescargas").dataset.carregado) {
                document.getElementById("listaDescargas").dataset.carregado = "1";
                buscarDescargas();
            }
        });
    });
}

function limparFiltrosDescargas() {
    document.getElementById("dPlaca").value = "";
    document.getElementById("dOperador").value = "";
    document.getElementById("dIndustria").value = "";
    document.getElementById("dStatus").value = "";
    document.getElementById("dDe").value = "";
    document.getElementById("dAte").value = "";

    buscarDescargas();
}

// ====================================
// INICIALIZAÇÃO
// ====================================
function iniciarConsultaDescargas() {
    configurarAbas();

    document.getElementById("btnBuscarDescargas")
        .addEventListener("click", buscarDescargas);

    document.getElementById("btnExportarDescargas")
        .addEventListener("click", exportarDescargas);

    document.getElementById("btnLimparDescargas")
        .addEventListener("click", limparFiltrosDescargas);

    const campoPlaca = document.getElementById("dPlaca");

    campoPlaca.addEventListener("input", function () {
        campoPlaca.value = normalizarPlacaD(campoPlaca.value);
    });

    ["dOperador", "dIndustria", "dDe", "dAte", "dStatus"].forEach(function (id) {
        document.getElementById(id).addEventListener("keydown", function (evento) {
            if (evento.key === "Enter") buscarDescargas();
        });
    });
}

document.addEventListener("DOMContentLoaded", iniciarConsultaDescargas);