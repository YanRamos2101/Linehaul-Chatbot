// ====================================
// CONFIGURAÇÃO
// ====================================
// O frontend é servido pelo próprio Express, então usamos a mesma origem.
// Se o arquivo for aberto direto do disco (file://), cai no servidor local.
const API_URL =
    location.protocol === "file:"
        ? "http://127.0.0.1:3000"
        : "";


// ====================================
// ESTADO
// ====================================
let operadorSelecionado = null;
let industriaSelecionada = null;
let descargaAtiva = null;
let fotoSelecionada = null;
let intervaloCronometro = null;

// ====================================
// UTILITÁRIOS
// ====================================
function normalizar(texto) {
    return String(texto || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .trim();
}

function normalizarPlaca(placa) {
    return String(placa || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
}

function placaValida(placa) {
    return (
        /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/.test(placa) ||
        /^[A-Z]{3}[0-9]{4}$/.test(placa)
    );
}

function mostrarAviso(mensagem, tipo) {
    const aviso = document.getElementById("aviso");
    aviso.textContent = mensagem;
    aviso.className = "aviso visivel " + (tipo || "erro");
}

function limparAviso() {
    const aviso = document.getElementById("aviso");
    aviso.className = "aviso";
    aviso.textContent = "";
}

async function chamar(metodo, rota, corpo, comToken) {
    const headers = { "Content-Type": "application/json" };

    if (comToken) {
    }

    const resposta = await fetch(API_URL + rota, {
        method: metodo,
        headers: headers,
        body: corpo ? JSON.stringify(corpo) : undefined
    });

    let dados = null;

    try {
        dados = await resposta.json();
    } catch (e) {
        dados = null;
    }

    return { status: resposta.status, dados: dados };
}

// ====================================
// SELETOR COM BUSCA
// ====================================
function criarSeletor(container, config) {
    const campo = document.createElement("input");
    campo.type = "text";
    campo.className = "seletor-campo";
    campo.placeholder = config.placeholder;
    campo.autocomplete = "off";
    campo.spellcheck = false;

    const lista = document.createElement("div");
    lista.className = "seletor-lista";
    lista.hidden = true;

    let itens = [];
    let indiceAtivo = -1;

    function renderizar(filtro) {
        const termo = normalizar(filtro);

        const visiveis = itens.filter(function (item) {
            return !termo || normalizar(item.label).indexOf(termo) !== -1;
        });

        lista.innerHTML = "";
        indiceAtivo = -1;

        if (visiveis.length === 0) {
            const vazio = document.createElement("div");
            vazio.className = "seletor-vazio";
            vazio.textContent = config.mensagemVazio || "Nenhum resultado";
            lista.appendChild(vazio);
            return;
        }

        visiveis.slice(0, 60).forEach(function (item) {
            const opcao = document.createElement("div");
            opcao.className = "seletor-item";
            opcao.textContent = item.label;

            opcao.addEventListener("mousedown", function (evento) {
                evento.preventDefault();
                escolher(item);
            });

            lista.appendChild(opcao);
        });
    }

    function escolher(item) {
        campo.value = item.label;
        campo.classList.add("selecionado");
        lista.hidden = true;
        config.onSelecionar(item);
    }

    function abrir() {
        lista.hidden = false;
        renderizar(campo.classList.contains("selecionado") ? "" : campo.value);
    }

    function fechar() {
        lista.hidden = true;
    }

    campo.addEventListener("focus", abrir);

    campo.addEventListener("input", function () {
        campo.classList.remove("selecionado");
        config.onSelecionar(null);
        lista.hidden = false;
        renderizar(campo.value);
    });

    campo.addEventListener("keydown", function (evento) {
        const opcoes = Array.prototype.slice.call(
            lista.querySelectorAll(".seletor-item")
        );

        if (evento.key === "ArrowDown") {
            evento.preventDefault();
            if (lista.hidden) abrir();
            indiceAtivo = Math.min(indiceAtivo + 1, opcoes.length - 1);
        } else if (evento.key === "ArrowUp") {
            evento.preventDefault();
            indiceAtivo = Math.max(indiceAtivo - 1, 0);
        } else if (evento.key === "Enter") {
            evento.preventDefault();
            if (!lista.hidden && opcoes[indiceAtivo]) {
                opcoes[indiceAtivo].dispatchEvent(new Event("mousedown"));
            }
            return;
        } else if (evento.key === "Escape") {
            fechar();
            return;
        } else {
            return;
        }

        opcoes.forEach(function (o) {
            o.classList.remove("ativo");
        });

        if (opcoes[indiceAtivo]) {
            opcoes[indiceAtivo].classList.add("ativo");
            opcoes[indiceAtivo].scrollIntoView({ block: "nearest" });
        }
    });

    campo.addEventListener("blur", function () {
        setTimeout(fechar, 120);
    });

    container.appendChild(campo);
    container.appendChild(lista);
    container.classList.add("seletor");

    return {
        definirItens: function (novos) {
            itens = novos;
        },
        valor: function () {
            return campo.value;
        },
        limpar: function () {
            campo.value = "";
            campo.classList.remove("selecionado");
            config.onSelecionar(null);
        }
    };
}

// ====================================
// CARREGAMENTO DOS CADASTROS
// ====================================
let seletorOperador = null;
let seletorIndustria = null;

async function carregarCadastros() {
    try {
        const [rOperadores, rIndustrias] = await Promise.all([
            chamar("GET", "/operadores"),
            chamar("GET", "/industrias")
        ]);

        if (rOperadores.status !== 200 || !Array.isArray(rOperadores.dados)) {
            mostrarAviso("Não foi possível carregar a lista de operadores.");
            return;
        }

        seletorOperador.definirItens(
            rOperadores.dados.map(function (o) {
                return { label: o.nome, id: o._id, dados: o };
            })
        );

        if (Array.isArray(rIndustrias.dados)) {
            seletorIndustria.definirItens(
                rIndustrias.dados.map(function (i) {
                    return { label: i.nome, id: i._id, dados: i };
                })
            );
        }

        // Pré-seleciona o último operador usado neste aparelho
        const ultimo = localStorage.getItem("ultimoOperadorDescarga");

        if (ultimo) {
            try {
                const dados = JSON.parse(ultimo);
                const encontrado = rOperadores.dados.find(function (o) {
                    return o._id === dados.id;
                });

                if (encontrado) {
                    const campoOperador = document.querySelector(
                        "#seletorOperador .seletor-campo"
                    );
                    campoOperador.value = encontrado.nome;
                    campoOperador.classList.add("selecionado");
                    operadorSelecionado = encontrado;
                    validarFormulario();
                }
            } catch (e) {
                // ignora cache inválido
            }
        }
    } catch (erro) {
        console.error(erro);
        mostrarAviso("Falha de conexão ao carregar operadores e indústrias.");
    }
}

// ====================================
// FORMULÁRIO
// ====================================
function validarFormulario() {
    const placa = normalizarPlaca(document.getElementById("placa").value);
    const botao = document.getElementById("btnIniciar");

    botao.disabled = !(
        operadorSelecionado &&
        industriaSelecionada &&
        placaValida(placa)
    );
}

function configurarPlaca() {
    const campo = document.getElementById("placa");

    campo.addEventListener("input", function () {
        campo.value = normalizarPlaca(campo.value);
        validarFormulario();
    });

    campo.addEventListener("blur", function () {
        const placa = normalizarPlaca(campo.value);

        if (placa && !placaValida(placa)) {
            mostrarAviso("Placa inválida. Use o formato ABC1D23 ou ABC1234.", "alerta");
        } else {
            limparAviso();
        }
    });
}

// ====================================
// INICIAR
// ====================================
async function iniciarDescarga() {
    limparAviso();

    const botao = document.getElementById("btnIniciar");
    const placa = normalizarPlaca(document.getElementById("placa").value);

    botao.disabled = true;
    botao.textContent = "REGISTRANDO...";

    try {
        const resultado = await chamar("POST", "/descargas/iniciar", {
            operador: operadorSelecionado._id,
            placa: placa,
            industriaNome: industriaSelecionada.nome
        }, true);

        if (resultado.status === 201) {
            localStorage.setItem("ultimoOperadorDescarga", JSON.stringify({
                id: operadorSelecionado._id,
                nome: operadorSelecionado.nome
            }));

            abrirPainelAtivo(resultado.dados.dados);
            return;
        }

        if (resultado.status === 409) {
            const aberta = resultado.dados && resultado.dados.dados;

            if (aberta) {
                mostrarAviso(
                    "A placa " + aberta.placa + " já tem descarga em andamento (" +
                    aberta.operadorNome + "). Abrindo o registro para finalizar.",
                    "alerta"
                );
                abrirPainelAtivo(aberta);
            } else {
                mostrarAviso("Já existe uma descarga em andamento para essa placa.", "alerta");
            }
            return;
        }

        const mensagem = resultado.dados && resultado.dados.erro
            ? resultado.dados.erro
            : "Não foi possível iniciar a descarga.";

        mostrarAviso(mensagem);
    } catch (erro) {
        console.error(erro);
        mostrarAviso("Falha de conexão. A descarga pode não ter sido registrada.");
    } finally {
        botao.textContent = "INICIAR DESCARGA";
        validarFormulario();
    }
}

// ====================================
// PAINEL ATIVO
// ====================================
function abrirPainelAtivo(descarga) {
    descargaAtiva = descarga;

    document.getElementById("formulario").hidden = true;
    document.getElementById("concluido").hidden = true;
    document.getElementById("painelAtivo").hidden = false;

    document.getElementById("ativoPlaca").textContent = descarga.placa;
    document.getElementById("ativoIndustria").textContent = descarga.industriaNome;
    document.getElementById("ativoOperador").textContent = descarga.operadorNome;

    const inicio = new Date(descarga.inicio);
    document.getElementById("ativoInicio").textContent =
        "Início: " + inicio.toLocaleString("pt-BR");

    document.getElementById("observacao").value = descarga.observacao || "";

    if (descarga.foto) {
        const preview = document.getElementById("previewFoto");
        preview.src = descarga.foto;
        preview.hidden = false;
    } else {
        document.getElementById("previewFoto").hidden = true;
    }

    localStorage.setItem("descargaAbertaId", descarga._id);

    iniciarCronometro(inicio);
}

function iniciarCronometro(inicio) {
    clearInterval(intervaloCronometro);

    function atualizar() {
        const segundos = Math.max(
            0,
            Math.floor((Date.now() - inicio.getTime()) / 1000)
        );

        const h = Math.floor(segundos / 3600);
        const m = Math.floor((segundos % 3600) / 60);
        const s = segundos % 60;

        const texto = h > 0
            ? h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0")
            : String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");

        document.getElementById("cronometro").textContent = texto;
    }

    atualizar();
    intervaloCronometro = setInterval(atualizar, 1000);
}

// ====================================
// FINALIZAR
// ====================================
async function finalizarDescarga() {
    if (!descargaAtiva) return;

    const botao = document.getElementById("btnFinalizar");
    botao.disabled = true;
    botao.textContent = "FINALIZANDO...";

    try {
        const resultado = await chamar(
            "PATCH",
            "/descargas/" + descargaAtiva._id + "/finalizar",
            {
                observacao: document.getElementById("observacao").value.trim() || null,
                foto: fotoSelecionada
            },
            true
        );

        if (resultado.status === 200) {
            const d = resultado.dados.dados;

            clearInterval(intervaloCronometro);
            localStorage.removeItem("descargaAbertaId");

            document.getElementById("painelAtivo").hidden = true;
            document.getElementById("concluido").hidden = false;

            document.getElementById("concluidoResumo").textContent =
                d.placa + " • " + d.industriaNome + " • " +
                d.duracaoMin + " min";
            return;
        }

        const mensagem = resultado.dados && resultado.dados.erro
            ? resultado.dados.erro
            : "Não foi possível finalizar a descarga.";

        mostrarAviso(mensagem);
    } catch (erro) {
        console.error(erro);
        mostrarAviso("Falha de conexão. A descarga pode não ter sido finalizada.");
    } finally {
        botao.disabled = false;
        botao.textContent = "FINALIZAR DESCARGA";
    }
}

function novaDescarga() {
    descargaAtiva = null;
    fotoSelecionada = null;
    clearInterval(intervaloCronometro);

    document.getElementById("painelAtivo").hidden = true;
    document.getElementById("concluido").hidden = true;
    document.getElementById("formulario").hidden = false;

    document.getElementById("placa").value = "";
    document.getElementById("observacao").value = "";
    document.getElementById("previewFoto").hidden = true;
    document.getElementById("inputFoto").value = "";

    seletorIndustria.limpar();
    industriaSelecionada = null;

    limparAviso();
    validarFormulario();
}

// ====================================
// FOTO
// ====================================
function configurarFoto() {
    document.getElementById("btnFoto").addEventListener("click", function () {
        document.getElementById("inputFoto").click();
    });

    document.getElementById("inputFoto").addEventListener("change", function (evento) {
        const arquivo = evento.target.files[0];
        if (!arquivo) return;

        const leitor = new FileReader();

        leitor.onload = function (e) {
            const img = new Image();

            img.onload = function () {
                const maximo = 800;
                let largura = img.width;
                let altura = img.height;

                if (largura > maximo || altura > maximo) {
                    if (largura > altura) {
                        altura = Math.round(altura * (maximo / largura));
                        largura = maximo;
                    } else {
                        largura = Math.round(largura * (maximo / altura));
                        altura = maximo;
                    }
                }

                const canvas = document.createElement("canvas");
                canvas.width = largura;
                canvas.height = altura;
                canvas.getContext("2d").drawImage(img, 0, 0, largura, altura);

                fotoSelecionada = canvas.toDataURL("image/jpeg", 0.7);

                const preview = document.getElementById("previewFoto");
                preview.src = fotoSelecionada;
                preview.hidden = false;
            };

            img.src = e.target.result;
        };

        leitor.readAsDataURL(arquivo);
    });
}

// ====================================
// RECUPERAR DESCARGA ABERTA
// ====================================
async function recuperarDescargaAberta() {
    const id = localStorage.getItem("descargaAbertaId");
    if (!id) return;

    try {
        const resultado = await chamar("GET", "/descargas?status=em_andamento");

        if (resultado.status !== 200 || !Array.isArray(resultado.dados)) return;

        const encontrada = resultado.dados.find(function (d) {
            return d._id === id;
        });

        if (encontrada) {
            abrirPainelAtivo(encontrada);
            mostrarAviso("Descarga em andamento recuperada.", "alerta");
        } else {
            localStorage.removeItem("descargaAbertaId");
        }
    } catch (erro) {
        console.error(erro);
    }
}

// ====================================
// INICIALIZAÇÃO
// ====================================
function iniciar() {
    seletorOperador = criarSeletor(
        document.getElementById("seletorOperador"),
        {
            placeholder: "Buscar operador...",
            mensagemVazio: "Nenhum operador encontrado",
            onSelecionar: function (item) {
                operadorSelecionado = item ? item.dados : null;
                validarFormulario();
            }
        }
    );

    seletorIndustria = criarSeletor(
        document.getElementById("seletorIndustria"),
        {
            placeholder: "Buscar indústria...",
            mensagemVazio: "Nenhuma indústria encontrada",
            onSelecionar: function (item) {
                industriaSelecionada = item ? item.dados : null;
                validarFormulario();
            }
        }
    );

    configurarPlaca();
    configurarFoto();

    document.getElementById("btnIniciar").addEventListener("click", iniciarDescarga);
    document.getElementById("btnFinalizar").addEventListener("click", finalizarDescarga);
    document.getElementById("btnNova").addEventListener("click", novaDescarga);

    carregarCadastros();
    recuperarDescargaAberta();
    validarFormulario();
}

document.addEventListener("DOMContentLoaded", iniciar);