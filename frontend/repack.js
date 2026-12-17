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

    document.getElementById("formCaixa").addEventListener("submit", registrarCaixa);
    document.getElementById("formDespejo").addEventListener("submit", registrarDespejo);

    carregarBases();
}

document.addEventListener("DOMContentLoaded", iniciarRepack);