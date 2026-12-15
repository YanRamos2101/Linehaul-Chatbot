// sessao.js - helpers de sessao compartilhados

async function apiFetch(rota, opcoes) {
    const config = Object.assign({ credentials: "same-origin" }, opcoes || {});
    const resposta = await fetch(rota, config);

    if (resposta.status === 401) {
        const voltar = encodeURIComponent(location.pathname + location.search);
        location.href = "login.html?voltar=" + voltar;
        throw new Error("Sessao expirada");
    }

    return resposta;
}

async function sairHub() {
    try {
        await fetch("/logout", {
            method: "POST",
            credentials: "same-origin"
        });
    } catch (erro) {
        console.error(erro);
    }

    location.href = "login.html";
}

async function nivelSessao() {
    try {
        const resposta = await fetch("/sessao", { credentials: "same-origin" });
        if (!resposta.ok) return null;
        const dados = await resposta.json();
        return dados.nivel;
    } catch (erro) {
        return null;
    }
}