// home.js - carrega o resumo do dia
// Se a API falhar, os cartoes continuam funcionando normalmente

async function carregarResumo() {
    const status = document.getElementById("resumoStatus");

    try {
        const resposta = await fetch("resumo");

        if (!resposta.ok) {
            throw new Error("HTTP " + resposta.status);
        }

        const dados = await resposta.json();

        document.getElementById("resumoViagensHoje").textContent = dados.viagensHoje;
        document.getElementById("resumoViagensAbertas").textContent = dados.viagensAbertas;
        document.getElementById("resumoDescargasHoje").textContent = dados.descargasHoje;

        const hora = new Date(dados.atualizadoEm).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit"
        });

        status.textContent = "Atualizado às " + hora;
        status.classList.remove("erro");
    } catch (erro) {
        status.textContent = "Resumo indisponível agora";
        status.classList.add("erro");
    }
}

document.addEventListener("DOMContentLoaded", carregarResumo);