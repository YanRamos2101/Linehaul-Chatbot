// nav.js - menu compartilhado do hub
// Uso: cada pagina inclui <div id="navHub"></div> e <body data-page="id-da-pagina">

const MENU_HUB = [
    { id: "home",        label: "Início",               href: "home.html",       icone: "🏠" },
    { id: "fulfillment", label: "Fulfillment",          href: "index.html",      icone: "🚛" },
    { id: "consultas",   label: "Consulta",             href: "consultas.html",  icone: "🔎" },
    { id: "descarga",    label: "Descarga de Veículos", href: "descarga.html",   icone: "🏗️", pronto: true },
    { id: "repack",      label: "Repack",               href: "repack.html",     icone: "📦", pronto: true },
    { id: "assistente",  label: "Assistente",           href: "assistente.html", icone: "💬", pronto: false }
];

function mostrarAvisoHub(mensagem) {
    let aviso = document.getElementById("avisoHub");

    if (!aviso) {
        aviso = document.createElement("div");
        aviso.id = "avisoHub";
        aviso.className = "aviso-hub";
        document.body.appendChild(aviso);
    }

    aviso.textContent = mensagem;
    aviso.classList.add("visivel");

    clearTimeout(window.__timerAvisoHub);
    window.__timerAvisoHub = setTimeout(function () {
        aviso.classList.remove("visivel");
    }, 2600);
}

// ====================================
// BOTAO SAIR
// Duas etapas para nao deslogar por toque acidental no patio.
// Limpa apenas o cookie de sessao: o localStorage fica intacto
// para uma viagem em andamento poder ser recuperada no proximo login.
// ====================================
function montarBotaoSair(nav) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "nav-hub-item nav-hub-sair";
    botao.textContent = "Sair";

    let confirmando = false;
    let timer = null;

    function restaurar() {
        confirmando = false;
        clearTimeout(timer);
        botao.classList.remove("confirmando");
        botao.textContent = "Sair";
    }

    botao.addEventListener("click", async function () {
        if (!confirmando) {
            confirmando = true;
            botao.classList.add("confirmando");
            botao.textContent = "Sair? Toque de novo";
            timer = setTimeout(restaurar, 4000);
            return;
        }

        clearTimeout(timer);
        botao.disabled = true;
        botao.textContent = "Saindo...";

        try {
            const resposta = await fetch("/logout", {
                method: "POST",
                credentials: "same-origin"
            });

            if (!resposta.ok) {
                console.error("Falha ao encerrar sessao no servidor");
            }
        } catch (erro) {
            console.error(erro);
        }

        location.href = "login.html";
    });

    nav.appendChild(botao);
}

function montarMenuHub() {
    const alvo = document.getElementById("navHub");
    if (!alvo) return;

    const paginaAtual = document.body.dataset.page || "";

    const nav = document.createElement("nav");
    nav.className = "nav-hub";
    nav.setAttribute("aria-label", "Menu principal");

    MENU_HUB.forEach(function (item) {
        const link = document.createElement("a");
        link.className = "nav-hub-item";
        link.href = item.pronto === false ? "#" : item.href;

        const icone = document.createElement("span");
        icone.className = "nav-hub-icone";
        icone.textContent = item.icone;

        const rotulo = document.createElement("span");
        rotulo.textContent = item.label;

        link.appendChild(icone);
        link.appendChild(rotulo);

        if (item.id === paginaAtual) {
            link.classList.add("ativo");
            link.setAttribute("aria-current", "page");
        }

        if (item.pronto === false) {
            link.classList.add("em-construcao");
            link.addEventListener("click", function (evento) {
                evento.preventDefault();
                mostrarAvisoHub(item.label + ": disponível em breve.");
            });
        }

        nav.appendChild(link);
    });

    montarBotaoSair(nav);

    alvo.appendChild(nav);
}

document.addEventListener("DOMContentLoaded", montarMenuHub);