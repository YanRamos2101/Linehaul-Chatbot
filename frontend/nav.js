// nav.js - menu compartilhado do hub
// Uso: cada pagina inclui <div id="navHub"></div> e <body data-page="id-da-pagina">

const MENU_HUB = [
    { id: "home",        label: "Início",               href: "home.html",       icone: "🏠" },
    { id: "fulfillment", label: "Fulfillment",          href: "index.html",      icone: "🚛" },
    { id: "consultas",   label: "Consulta de Viagens",  href: "consultas.html",  icone: "🔎" },
    { id: "descarga",    label: "Descarga de Veículos", href: "descarga.html",   icone: "🏗️", pronto: true },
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

    alvo.appendChild(nav);
}

document.addEventListener("DOMContentLoaded", montarMenuHub);