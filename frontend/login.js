let nivelEscolhido = "operacao";

function configurarNiveis() {
    const botoes = document.querySelectorAll(".nivel");

    botoes.forEach(function (botao) {
        botao.addEventListener("click", function () {
            botoes.forEach(function (b) {
                b.classList.remove("ativo");
            });

            botao.classList.add("ativo");
            nivelEscolhido = botao.dataset.nivel;

            document.getElementById("senha").value = "";
            document.getElementById("erro").textContent = "";
            document.getElementById("senha").focus();
        });
    });
}

async function entrar(evento) {
    evento.preventDefault();

    const senha = document.getElementById("senha").value;
    const erro = document.getElementById("erro");
    const botao = document.getElementById("btnEntrar");

    erro.textContent = "";
    botao.disabled = true;
    botao.textContent = "ENTRANDO...";

    try {
        const resposta = await fetch("/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ nivel: nivelEscolhido, senha: senha })
        });

        const dados = await resposta.json();

        if (!resposta.ok || !dados.sucesso) {
            erro.textContent = dados.erro || "Não foi possível entrar.";
            document.getElementById("senha").value = "";
            document.getElementById("senha").focus();
            return;
        }

        const params = new URLSearchParams(location.search);
        const voltar = params.get("voltar");

        location.href = voltar && voltar.startsWith("/") ? voltar : "home.html";
    } catch (erroConexao) {
        console.error(erroConexao);
        erro.textContent = "Falha de conexão com o servidor.";
    } finally {
        botao.disabled = false;
        botao.textContent = "ENTRAR";
    }
}

document.addEventListener("DOMContentLoaded", function () {
    configurarNiveis();
    document.getElementById("formLogin").addEventListener("submit", entrar);
    document.getElementById("senha").focus();
});