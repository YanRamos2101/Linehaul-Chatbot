// ====================================
// REPACK - CAIXAS REPECADAS E PRODUTO DESPEJADO
// ====================================

const RP_BASE = location.protocol === "file:" ? "http://127.0.0.1:3000" : "";

const estado = {
    produtos: [],
    ajudantes: [],
    turno: null,
    unidade: null,
    carregando: true
};

const combos = {};

// ====================================
// UTILITÁRIOS
// ====================================
function normalizarBusca(texto) {
    return String(texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function hojeISO() {
    const agora = new Date();
    const dois = function (n) { return String(n).padStart(2, "0"); };

    return agora.getFullYear() + "-" +
        dois(agora.getMonth() + 1) + "-" +
        dois(agora.getDate());
}

function formatarDataBR(iso) {
    if (!iso) return "-";

    const partes = String(iso).split("-");
    if (partes.length !== 3) return iso;

    return partes[2] + "/" + partes[1] + "/" + partes[0];
}

function mostrarAviso(mensagem, tipo) {
    const aviso = document.getElementById("aviso");

    aviso.textContent = mensagem;
    aviso.className = "aviso visivel " + (tipo || "erro");
}

function limparAviso() {
    const aviso = document.getElementById("aviso");

    aviso.textContent = "";
    aviso.className = "aviso";
}

// ====================================
// COMBO PESQUISÁVEL
// Filtra código e nome, ignorando acento e caixa.
// Só aceita item da lista: digitar texto livre não registra.
// ====================================
function criarCombo(idRaiz) {
    const raiz = document.getElementById(idRaiz);
    const campo = raiz.querySelector(".combo-campo");
    const lista = raiz.querySelector(".combo-lista");

    let opcoes = [];
    let filtradas = [];
    let selecionado = null;
    let indice = -1;

    const LIMITE = 60;

    function fechar() {
        lista.hidden = true;
        lista.innerHTML = "";
        indice = -1;
    }

    function marcarAtivo() {
        const itens = lista.querySelectorAll(".combo-item");

        itens.forEach(function (item, posicao) {
            if (posicao === indice) {
                item.classList.add("ativo");
                item.scrollIntoView({ block: "nearest" });
            } else {
                item.classList.remove("ativo");
            }
        });
    }

    function escolher(item) {
        if (!item) return;

        selecionado = item;
        campo.value = item.nome;
        raiz.dataset.codigo = item.codigo || "";
        raiz.classList.add("preenchido");
        fechar();
    }

    function renderizar(termo) {
        const busca = normalizarBusca(termo);

        filtradas = opcoes.filter(function (item) {
            if (!busca) return true;

            const alvo = normalizarBusca((item.codigo || "") + " " + item.nome);

            return alvo.indexOf(busca) !== -1;
        });

        if (!filtradas.length) {
            lista.innerHTML = "<p class='combo-vazio'>Nenhum item encontrado.</p>";
            lista.hidden = false;
            indice = -1;
            return;
        }

        const visiveis = filtradas.slice(0, LIMITE);

        lista.innerHTML = visiveis.map(function (item, posicao) {
            const mostrarCodigo = item.codigo &&
                normalizarBusca(item.codigo) !== normalizarBusca(item.nome);

            return "<button type='button' class='combo-item' data-posicao='" + posicao + "'>" +
                (mostrarCodigo
                    ? "<span class='combo-cod'>" + escaparHTML(item.codigo) + "</span>"
                    : "") +
                "<span class='combo-nome'>" + escaparHTML(item.nome) + "</span>" +
                "</button>";
        }).join("");

        lista.hidden = false;
        indice = -1;
    }

    campo.addEventListener("input", function () {
        selecionado = null;
        raiz.classList.remove("preenchido");
        raiz.dataset.codigo = "";
        renderizar(campo.value);
    });

    campo.addEventListener("focus", function () {
        renderizar(campo.value);
    });

    campo.addEventListener("keydown", function (evento) {
        if (evento.key === "ArrowDown") {
            evento.preventDefault();

            if (lista.hidden) {
                renderizar(campo.value);
                return;
            }

            if (!filtradas.length) return;

            indice = Math.min(indice + 1, Math.min(filtradas.length, LIMITE) - 1);
            marcarAtivo();
            return;
        }

        if (evento.key === "ArrowUp") {
            evento.preventDefault();

            if (lista.hidden || !filtradas.length) return;

            indice = Math.max(indice - 1, 0);
            marcarAtivo();
            return;
        }

        if (evento.key === "Enter") {
            if (!lista.hidden && indice >= 0 && filtradas[indice]) {
                evento.preventDefault();
                escolher(filtradas[indice]);
            }

            return;
        }

        if (evento.key === "Escape") {
            fechar();
        }
    });

    campo.addEventListener("blur", function () {
        setTimeout(fechar, 150);
    });

    lista.addEventListener("mousedown", function (evento) {
        const botao = evento.target.closest(".combo-item");

        if (!botao) return;

        evento.preventDefault();
        escolher(filtradas[Number(botao.dataset.posicao)]);
    });

    return {
        definirOpcoes: function (novas) {
            opcoes = Array.isArray(novas) ? novas : [];
        },
        selecionado: function () {
            return selecionado;
        },
        limpar: function () {
            selecionado = null;
            campo.value = "";
            raiz.dataset.codigo = "";
            raiz.classList.remove("preenchido");
            fechar();
        }
    };
}

// ====================================
// BASES
// ====================================
async function carregarBases() {
    const status = document.getElementById("baseStatus");

    try {
        const respostas = await Promise.all([
            apiFetch(RP_BASE + "/produtos"),
            apiFetch(RP_BASE + "/ajudantes")
        ]);

        const listaProdutos = await respostas[0].json();
        const listaAjudantes = await respostas[1].json();

        if (!Array.isArray(listaProdutos) || !Array.isArray(listaAjudantes)) {
            throw new Error("Resposta inesperada do servidor.");
        }

        estado.produtos = listaProdutos;
        estado.ajudantes = listaAjudantes;

        combos.produtoCaixa.definirOpcoes(estado.produtos);
        combos.produtoDespejo.definirOpcoes(estado.produtos);
        combos.ajudanteCaixa.definirOpcoes(estado.ajudantes);

        status.textContent =
            estado.produtos.length + " produto(s) e " +
            estado.ajudantes.length + " ajudante(s) na base.";

        if (!estado.produtos.length) {
            mostrarAviso("A base de produtos está vazia. Peça à liderança para importar a planilha.", "erro");
        }

        if (!estado.ajudantes.length) {
            mostrarAviso("A base de ajudantes está vazia. Peça à liderança para importar a planilha.", "erro");
        }
    } catch (erro) {
        console.error(erro);
        status.textContent = "Falha ao carregar as bases.";
        mostrarAviso("Não foi possível carregar as bases de produtos e ajudantes.", "erro");
    } finally {
        estado.carregando = false;
    }
}

// ====================================
// TOGGLES
// ====================================
function configurarToggle(idRaiz, chave, atributo) {
    const raiz = document.getElementById(idRaiz);
    const botoes = raiz.querySelectorAll("button");

    botoes.forEach(function (botao) {
        botao.addEventListener("click", function () {
            botoes.forEach(function (outro) {
                outro.classList.remove("ativo");
            });

            botao.classList.add("ativo");
            estado[chave] = botao.dataset[atributo];
            limparAviso();
        });
    });
}

// ====================================
// REGISTRO DE CAIXAS
// ====================================
async function registrarCaixa(evento) {
    evento.preventDefault();
    limparAviso();

    esconderSucesso("sucessoCaixas");

    const data = document.getElementById("dataCaixa").value;
    const quantidade = Number(document.getElementById("quantidadeCaixa").value);

    const ajudante = combos.ajudanteCaixa.selecionado();
    const produto = combos.produtoCaixa.selecionado();

    if (!data) {
        return mostrarAviso("Informe a data do repack.", "erro");
    }

    if (!ajudante) {
        return mostrarAviso("Selecione o ajudante na lista.", "erro");
    }

    if (!estado.turno) {
        return mostrarAviso("Selecione o turno.", "erro");
    }

    if (!produto) {
        return mostrarAviso("Selecione o produto na lista.", "erro");
    }

    if (!isFinite(quantidade) || quantidade <= 0) {
        return mostrarAviso("A quantidade de caixas precisa ser maior que zero.", "erro");
    }

    const botao = document.getElementById("btnSalvarCaixa");

    botao.disabled = true;
    botao.textContent = "REGISTRANDO...";

    try {
        const resposta = await apiFetch(RP_BASE + "/repack/caixas", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
                data: data,
                codigo: produto.codigo || "",
                produto: produto.nome,
                ajudante: ajudante.nome,
                turno: estado.turno,
                quantidade: quantidade
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.sucesso) {
            return mostrarAviso(dados.erro || "Não foi possível registrar.", "erro");
        }

        mostrarSucessoCaixa({
            data: data,
            ajudante: ajudante.nome,
            turno: estado.turno,
            produto: produto.nome,
            codigo: produto.codigo || "",
            quantidade: quantidade
        });

        combos.ajudanteCaixa.limpar();
        combos.produtoCaixa.limpar();
        document.getElementById("quantidadeCaixa").value = "";
    } catch (erro) {
        console.error(erro);
        mostrarAviso("Falha de conexão ao registrar.", "erro");
    } finally {
        botao.disabled = false;
        botao.textContent = "REGISTRAR CAIXAS";
    }
}

function mostrarSucessoCaixa(dados) {
    const bloco = document.getElementById("sucessoCaixas");

    bloco.innerHTML = `
        <h2>Caixas registradas</h2>
        <p><b>Data:</b> ${escaparHTML(formatarDataBR(dados.data))}</p>
        <p><b>Ajudante:</b> ${escaparHTML(dados.ajudante)}</p>
        <p><b>Turno:</b> ${escaparHTML(dados.turno)}</p>
        <p><b>Produto:</b> ${escaparHTML(dados.produto)}</p>
        ${dados.codigo ? `<p><b>Código:</b> ${escaparHTML(dados.codigo)}</p>` : ""}
        <p><b>Quantidade:</b> ${escaparHTML(String(dados.quantidade))} caixa(s)</p>
        <button type="button" class="btn-secundario" id="btnNovoRegistro">NOVO REGISTRO</button>
    `;

    bloco.hidden = false;
    bloco.scrollIntoView({ behavior: "smooth", block: "nearest" });

    document.getElementById("btnNovoRegistro").addEventListener("click", function () {
        esconderSucesso("sucessoCaixas");
    });
}

// ====================================
// REGISTRO DE DESPEJO
// ====================================
async function registrarDespejo(evento) {
    evento.preventDefault();
    limparAviso();

    esconderSucesso("sucessoDespejo");

    const data = document.getElementById("dataDespejo").value;
    const quantidade = Number(document.getElementById("quantidadeDespejo").value);
    const produto = combos.produtoDespejo.selecionado();

    if (!data) {
        return mostrarAviso("Informe a data do despejo.", "erro");
    }

    if (!produto) {
        return mostrarAviso("Selecione o produto na lista.", "erro");
    }

    if (!estado.unidade) {
        return mostrarAviso("Selecione a unidade: caixa ou unidade.", "erro");
    }

    if (!isFinite(quantidade) || quantidade <= 0) {
        return mostrarAviso("A quantidade precisa ser maior que zero.", "erro");
    }

    const botao = document.getElementById("btnSalvarDespejo");

    botao.disabled = true;
    botao.textContent = "REGISTRANDO...";

    try {
        const resposta = await apiFetch(RP_BASE + "/repack/despejos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
                data: data,
                codigo: produto.codigo || "",
                produto: produto.nome,
                quantidade: quantidade,
                unidade: estado.unidade
            })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.sucesso) {
            return mostrarAviso(dados.erro || "Não foi possível registrar.", "erro");
        }

        mostrarSucessoDespejo({
            data: data,
            produto: produto.nome,
            codigo: produto.codigo || "",
            quantidade: quantidade,
            unidade: estado.unidade
        });

        combos.produtoDespejo.limpar();
        document.getElementById("quantidadeDespejo").value = "";
    } catch (erro) {
        console.error(erro);
        mostrarAviso("Falha de conexão ao registrar.", "erro");
    } finally {
        botao.disabled = false;
        botao.textContent = "REGISTRAR DESPEJO";
    }
}

function mostrarSucessoDespejo(dados) {
    const bloco = document.getElementById("sucessoDespejo");

    bloco.innerHTML = `
        <h2>Despejo registrado</h2>
        <p><b>Data:</b> ${escaparHTML(formatarDataBR(dados.data))}</p>
        <p><b>Produto:</b> ${escaparHTML(dados.produto)}</p>
        ${dados.codigo ? `<p><b>Código:</b> ${escaparHTML(dados.codigo)}</p>` : ""}
        <p><b>Quantidade:</b> ${escaparHTML(String(dados.quantidade))} ${escaparHTML(dados.unidade)}(s)</p>
        <button type="button" class="btn-secundario" id="btnNovoDespejo">NOVO REGISTRO</button>
    `;

    bloco.hidden = false;
    bloco.scrollIntoView({ behavior: "smooth", block: "nearest" });

    document.getElementById("btnNovoDespejo").addEventListener("click", function () {
        esconderSucesso("sucessoDespejo");
    });
}

function esconderSucesso(id) {
    const bloco = document.getElementById(id);

    if (!bloco) return;

    bloco.hidden = true;
    bloco.innerHTML = "";
}

// ====================================
// ABAS
// ====================================
function configurarAbas() {
    const abas = document.querySelectorAll(".aba");

    abas.forEach(function (aba) {
        aba.addEventListener("click", function () {
            abas.forEach(function (outra) {
                outra.classList.remove("ativo");
            });

            aba.classList.add("ativo");
            limparAviso();

            const alvo = aba.dataset.aba;

            document.getElementById("abaCaixas").hidden = alvo !== "caixas";
            document.getElementById("abaDespejo").hidden = alvo !== "despejo";
            document.getElementById("abaConsulta").hidden = alvo !== "consulta";
            document.getElementById("abaBases").hidden = alvo !== "bases";

            if (alvo === "consulta" && !consultaRepack.carregada) {
                buscarRepack();
            }

            if (alvo === "bases") {
                atualizarStatusBases();
            }
        });
    });
}
// ====================================
// INICIALIZAÇÃO
// ====================================
function iniciarRepack() {
    combos.ajudanteCaixa = criarCombo("comboAjudante");
    combos.produtoCaixa = criarCombo("comboProdutoCaixa");
    combos.produtoDespejo = criarCombo("comboProdutoDespejo");

    document.getElementById("dataCaixa").value = hojeISO();
    document.getElementById("dataDespejo").value = hojeISO();

    configurarAbas();
    configurarToggle("toggleTurno", "turno", "turno");
    configurarToggle("toggleUnidade", "unidade", "unidade");

    configurarTipoRepack();
    configurarToggle("toggleFiltroTurno", "filtroTurno", "turno");
    configurarToggle("toggleFiltroUnidade", "filtroUnidade", "unidade");

    configurarImportacao();

    document.getElementById("formCaixa").addEventListener("submit", registrarCaixa);
    document.getElementById("formDespejo").addEventListener("submit", registrarDespejo);

    document.getElementById("btnBuscarRepack").addEventListener("click", buscarRepack);
    document.getElementById("btnExportarRepack").addEventListener("click", exportarRepack);
    document.getElementById("btnLimparRepack").addEventListener("click", limparFiltrosRepack);

    ["cDe", "cAte", "cProduto"].forEach(function (id) {
        document.getElementById(id).addEventListener("keydown", function (evento) {
            if (evento.key === "Enter") buscarRepack();
        });
    });

    ajustarExportacaoPorNivel();
    ajustarBasesPorNivel();
    carregarBases();
}

// ====================================
// CONSULTA E EXPORTAÇÃO
// ====================================
const consultaRepack = {
    tipo: "caixas",
    carregada: false
};

function montarQueryConsulta() {
    const partes = [];

    const de = document.getElementById("cDe").value;
    const ate = document.getElementById("cAte").value;
    const produto = document.getElementById("cProduto").value.trim();

    if (de) partes.push("de=" + encodeURIComponent(de));
    if (ate) partes.push("ate=" + encodeURIComponent(ate));
    if (produto) partes.push("produto=" + encodeURIComponent(produto));

    if (consultaRepack.tipo === "caixas" && estado.filtroTurno) {
        partes.push("turno=" + encodeURIComponent(estado.filtroTurno));
    }

    if (consultaRepack.tipo === "despejos" && estado.filtroUnidade) {
        partes.push("unidade=" + encodeURIComponent(estado.filtroUnidade));
    }

    return partes.length ? "?" + partes.join("&") : "";
}

function periodoConsultaValido() {
    const de = document.getElementById("cDe").value;
    const ate = document.getElementById("cAte").value;

    if (de && ate && de > ate) {
        alert("A data inicial não pode ser maior que a data final.");
        return false;
    }

    return true;
}

async function buscarRepack() {
    if (!periodoConsultaValido()) return;

    limparAviso();

    const lista = document.getElementById("listaRepack");
    const resumo = document.getElementById("resumoRepack");

    lista.innerHTML = "<p class='vazio'>Carregando...</p>";
    resumo.textContent = "";

    const rota = consultaRepack.tipo === "caixas"
        ? "/repack/caixas"
        : "/repack/despejos";

    try {
        const resposta = await apiFetch(RP_BASE + rota + montarQueryConsulta());

        if (!resposta.ok) {
            lista.innerHTML = "<p class='vazio'>Erro ao consultar o repack.</p>";
            return;
        }

        const dados = await resposta.json();

        if (!Array.isArray(dados)) {
            lista.innerHTML = "<p class='vazio'>Resposta inesperada do servidor.</p>";
            return;
        }

        consultaRepack.carregada = true;
        renderizarRepack(dados);
    } catch (erro) {
        console.error(erro);
        lista.innerHTML = "<p class='vazio'>Falha de conexão ao consultar.</p>";
    }
}

function renderizarRepack(lista) {
    const container = document.getElementById("listaRepack");
    const resumo = document.getElementById("resumoRepack");

    container.innerHTML = "";

    if (!lista.length) {
        container.innerHTML = "<p class='vazio'>Nenhum registro encontrado.</p>";
        resumo.textContent = "";
        return;
    }

    let texto = lista.length + " registro(s)";

    if (lista.length === 2000) {
        texto += " (limite da tela, refine o período)";
    }

    if (consultaRepack.tipo === "caixas") {
        const total = lista.reduce(function (soma, item) {
            return soma + Number(item.quantidade || 0);
        }, 0);

        texto += " · total: " + total + " caixa(s)";
    } else {
        const caixas = lista
            .filter(function (item) { return item.unidade === "caixa"; })
            .reduce(function (soma, item) {
                return soma + Number(item.quantidade || 0);
            }, 0);

        const unidades = lista
            .filter(function (item) { return item.unidade === "unidade"; })
            .reduce(function (soma, item) {
                return soma + Number(item.quantidade || 0);
            }, 0);

        texto += " · " + caixas + " caixa(s) e " + unidades + " unidade(s)";
    }

    resumo.textContent = texto;

    lista.forEach(function (item) {
        const data = formatarDataBR(String(item.data || "").slice(0, 10));
        const quantidade = Number(item.quantidade || 0);

        if (consultaRepack.tipo === "caixas") {
            container.innerHTML += `
                <div class="registro-card">
                    <div class="registro-topo">
                        <span class="registro-data">${escaparHTML(data)}</span>
                        <span class="registro-badge">Turno ${escaparHTML(item.turno || "-")}</span>
                    </div>
                    <p class="registro-linha"><b>Ajudante:</b> ${escaparHTML(item.ajudante || "-")}</p>
                    <p class="registro-linha"><b>Produto:</b> ${escaparHTML(item.produto || "-")}</p>
                    ${item.codigo ? `<p class="registro-linha"><b>Código:</b> ${escaparHTML(item.codigo)}</p>` : ""}
                    <p class="registro-qtd">${escaparHTML(String(quantidade))} caixa(s)</p>
                </div>
            `;
        } else {
            container.innerHTML += `
                <div class="registro-card">
                    <div class="registro-topo">
                        <span class="registro-data">${escaparHTML(data)}</span>
                        <span class="registro-badge">${escaparHTML(item.unidade || "-")}</span>
                    </div>
                    <p class="registro-linha"><b>Produto:</b> ${escaparHTML(item.produto || "-")}</p>
                    ${item.codigo ? `<p class="registro-linha"><b>Código:</b> ${escaparHTML(item.codigo)}</p>` : ""}
                    <p class="registro-qtd">${escaparHTML(String(quantidade))} ${escaparHTML(item.unidade || "")}(s)</p>
                </div>
            `;
        }
    });
}

async function exportarRepack() {
    if (!periodoConsultaValido()) return;

    const botao = document.getElementById("btnExportarRepack");
    const textoOriginal = botao.textContent;

    botao.disabled = true;
    botao.textContent = "Gerando...";

    const rota = consultaRepack.tipo === "caixas"
        ? "/repack/caixas/export"
        : "/repack/despejos/export";

    try {
        const resposta = await apiFetch(RP_BASE + rota + montarQueryConsulta());

        if (resposta.status === 403) {
            alert("Sua sessão não tem permissão para exportar. Use o acesso de liderança.");
            return;
        }

        if (!resposta.ok) {
            alert("Erro ao exportar. Tente novamente.");
            return;
        }

        const blob = await resposta.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        const hoje = new Date().toISOString().slice(0, 10);
        const nome = consultaRepack.tipo === "caixas"
            ? "repack-caixas-" + hoje + ".xlsx"
            : "repack-despejos-" + hoje + ".xlsx";

        link.href = url;
        link.download = nome;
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

function limparFiltrosRepack() {
    document.getElementById("cDe").value = "";
    document.getElementById("cAte").value = "";
    document.getElementById("cProduto").value = "";

    estado.filtroTurno = null;
    estado.filtroUnidade = null;

    document.querySelectorAll("#toggleFiltroTurno button").forEach(function (botao) {
        botao.classList.remove("ativo");
    });

    document.querySelectorAll("#toggleFiltroUnidade button").forEach(function (botao) {
        botao.classList.remove("ativo");
    });

    buscarRepack();
}

function configurarTipoRepack() {
    const raiz = document.getElementById("toggleTipoRepack");
    const botoes = raiz.querySelectorAll("button");

    botoes.forEach(function (botao) {
        botao.addEventListener("click", function () {
            botoes.forEach(function (outro) {
                outro.classList.remove("ativo");
            });

            botao.classList.add("ativo");
            consultaRepack.tipo = botao.dataset.tipo;

            const ehCaixa = consultaRepack.tipo === "caixas";

            document.getElementById("grupoTurnoFiltro").hidden = !ehCaixa;
            document.getElementById("grupoUnidadeFiltro").hidden = ehCaixa;

            estado.filtroTurno = null;
            estado.filtroUnidade = null;

            document.querySelectorAll("#toggleFiltroTurno button").forEach(function (b) {
                b.classList.remove("ativo");
            });

            document.querySelectorAll("#toggleFiltroUnidade button").forEach(function (b) {
                b.classList.remove("ativo");
            });

            buscarRepack();
        });
    });
}

async function ajustarExportacaoPorNivel() {
    const botao = document.getElementById("btnExportarRepack");
    const nivel = await nivelSessao();

    if (nivel !== "lideranca") {
        botao.hidden = true;
    }
}

// ====================================
// BASES — IMPORTAÇÃO DE PLANILHA
// Só liderança vê esta aba e só liderança importa.
// ====================================
const LIMITE_ARQUIVO_MB = 8;

function escolherElemento(sufixo, tipo) {
    return document.getElementById(sufixo + tipo);
}

function arquivoParaBase64(arquivo) {
    return new Promise(function (resolve, reject) {
        const leitor = new FileReader();

        leitor.onload = function () {
            const resultado = String(leitor.result || "");
            const virgula = resultado.indexOf(",");

            resolve({
                base64: virgula === -1 ? resultado : resultado.slice(virgula + 1),
                nome: arquivo.name
            });
        };

        leitor.onerror = function () {
            reject(new Error("Não foi possível ler o arquivo."));
        };

        leitor.readAsDataURL(arquivo);
    });
}

function mostrarResultadoImportacao(tipo, dados, erro) {
    const bloco = document.getElementById("resultado" + tipo);

    bloco.hidden = false;

    if (erro) {
        bloco.className = "resultado-importacao erro";
        bloco.innerHTML = "<p><b>Importação não realizada</b></p><p>" +
            escaparHTML(erro) + "</p>";
        return;
    }

    bloco.className = "resultado-importacao";
    bloco.innerHTML = `
        <p><b>Importação concluída</b></p>
        <p>Linhas lidas: ${escaparHTML(String(dados.linhasLidas || 0))}</p>
        <p>Itens válidos: ${escaparHTML(String(dados.recebidos || 0))}</p>
        <p>Novos: ${escaparHTML(String(dados.novos || 0))}</p>
        <p>Atualizados: ${escaparHTML(String(dados.atualizados || 0))}</p>
        <p><b>Total na base: ${escaparHTML(String(dados.totalNaBase || 0))}</b></p>
    `;
}

async function importarBaseFront(tipo) {
    limparAviso();

    const nomeTipo = tipo === "Produtos" ? "Produtos" : "Ajudantes";
    const rota = tipo === "Produtos" ? "/produtos/importar" : "/ajudantes/importar";

    const input = document.getElementById("arquivo" + tipo);
    const botao = document.getElementById("btnImportar" + tipo);
    const bloco = document.getElementById("resultado" + tipo);

    const arquivo = input.files && input.files[0];

    if (!arquivo) {
        mostrarResultadoImportacao(tipo, null, "Escolha um arquivo .csv ou .xlsx antes de importar.");
        return;
    }

    if (arquivo.size > LIMITE_ARQUIVO_MB * 1024 * 1024) {
        mostrarResultadoImportacao(
            tipo, null,
            "Arquivo acima de " + LIMITE_ARQUIVO_MB + " MB. Divida a planilha em partes."
        );
        return;
    }

    const textoOriginal = botao.textContent;

    botao.disabled = true;
    botao.textContent = "IMPORTANDO...";
    bloco.hidden = true;

    try {
        const lido = await arquivoParaBase64(arquivo);

        const resposta = await apiFetch(RP_BASE + rota, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
                nomeArquivo: lido.nome,
                arquivo: lido.base64
            })
        });

        if (resposta.status === 403) {
            mostrarResultadoImportacao(tipo, null, "Sua sessão não tem permissão para importar. Use o acesso de liderança.");
            return;
        }

        let dados = null;

        try {
            dados = await resposta.json();
        } catch (e) {
            dados = null;
        }

        if (!resposta.ok || !dados || !dados.sucesso) {
            mostrarResultadoImportacao(
                tipo, null,
                (dados && dados.erro) || "Falha ao importar o arquivo."
            );
            return;
        }

        mostrarResultadoImportacao(tipo, dados);

        input.value = "";

        // Recarrega as bases e atualiza os combos dos formulários
        await carregarBases();
        atualizarStatusBases();
    } catch (erro) {
        console.error(erro);
        mostrarResultadoImportacao(tipo, null, "Falha de conexão ao importar.");
    } finally {
        botao.disabled = false;
        botao.textContent = textoOriginal;
    }
}

function atualizarStatusBases() {
    const produtos = document.getElementById("statusBaseProdutos");
    const ajudantes = document.getElementById("statusBaseAjudantes");

    if (produtos) {
        produtos.textContent = estado.produtos.length +
            " produto(s) na base.";
    }

    if (ajudantes) {
        ajudantes.textContent = estado.ajudantes.length +
            " ajudante(s) na base.";
    }
}

function configurarImportacao() {
    document.getElementById("btnImportarProdutos")
        .addEventListener("click", function () {
            importarBaseFront("Produtos");
        });

    document.getElementById("btnImportarAjudantes")
        .addEventListener("click", function () {
            importarBaseFront("Ajudantes");
        });
}

async function ajustarBasesPorNivel() {
    const botaoAba = document.getElementById("abaBasesBtn");
    const nivel = await nivelSessao();

    if (nivel !== "lideranca") {
        botaoAba.hidden = true;
        document.getElementById("abaBases").hidden = true;
        return;
    }

    botaoAba.hidden = false;
    atualizarStatusBases();
}

document.addEventListener("DOMContentLoaded", iniciarRepack);