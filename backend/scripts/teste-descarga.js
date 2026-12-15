const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, "..", "atlas.env")
});

const mongoose = require("mongoose");
const Descarga = require("../models/descarga");

const BASE = "http://127.0.0.1:" + (process.env.PORT || 3000);
const SENHA_OPERACAO = process.env.SENHA_OPERACAO;
const SENHA_LIDERANCA = process.env.SENHA_LIDERANCA;

// Placa reservada para teste. O script apaga os registros dela
// antes e depois de rodar, para as contagens serem exatas.
const PLACA_TESTE = "TST1A23";

const sessao = { operacao: null, lideranca: null };

let operadorId = null;
let industriaNome = null;
let descargaId = null;

// ====================================
// LIMPEZA NO BANCO
// ====================================
async function conectarBanco() {
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(process.env.MONGODB_URI);
    }
}

async function limparPlacaTeste() {
    await conectarBanco();

    const resultado = await Descarga.deleteMany({ placa: PLACA_TESTE });

    return resultado.deletedCount || 0;
}

// ====================================
// CLIENTE HTTP
// ====================================
async function req(metodo, rota, corpo, nivel) {
    const headers = { "Content-Type": "application/json" };
    const cookie = nivel ? sessao[nivel] : null;

    if (cookie) {
        headers["Cookie"] = cookie;
    }

    const resposta = await fetch(BASE + rota, {
        method: metodo,
        headers: headers,
        body: corpo ? JSON.stringify(corpo) : undefined
    });

    const tipo = resposta.headers.get("content-type") || "";

    let dados;

    if (tipo.indexOf("application/json") !== -1) {
        dados = await resposta.json();
    } else {
        const buffer = Buffer.from(await resposta.arrayBuffer());
        dados = { bytes: buffer.length, tipo: tipo };
    }

    return { status: resposta.status, dados: dados };
}

async function login(nivel, senha) {
    const resposta = await fetch(BASE + "/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nivel: nivel, senha: senha })
    });

    const dados = await resposta.json().catch(function () {
        return null;
    });

    const setCookie = resposta.headers.get("set-cookie");

    if (!resposta.ok || !setCookie) {
        return { ok: false, status: resposta.status, dados: dados };
    }

    sessao[nivel] = setCookie.split(";")[0];

    return { ok: true, status: resposta.status, dados: dados };
}

function ok(condicao, mensagem) {
    console.log((condicao ? "  OK   " : " FALHOU ") + mensagem);

    if (!condicao) {
        process.exitCode = 1;
    }
}

// ====================================
// EXECUCAO
// ====================================
async function executar() {
    console.log("Base: " + BASE + "\n");

    if (!SENHA_OPERACAO || !SENHA_LIDERANCA) {
        console.log("SENHA_OPERACAO e SENHA_LIDERANCA precisam estar no atlas.env.");
        return;
    }

    // ---------- LIMPEZA INICIAL ----------
    console.log("== Limpeza inicial ==");

    try {
        const removidos = await limparPlacaTeste();
        console.log("  " + removidos + " registro(s) anterior(es) da placa " + PLACA_TESTE + " removido(s)\n");
    } catch (erro) {
        console.log("  Nao foi possivel limpar o banco: " + erro.message);
        console.log("  O teste vai rodar, mas as contagens podem falhar.\n");
    }

    // ---------- AMBIENTE ----------
    console.log("== Ambiente ==");

    const rHealth = await req("GET", "/health");
    ok(rHealth.status === 200, "GET /health responde 200 (recebeu " + rHealth.status + ")");

    console.log("");

    // ---------- BLOQUEIO SEM SESSAO ----------
    console.log("== Bloqueio sem sessao ==");

    const rConsultasSem = await req("GET", "/consultas");
    ok(rConsultasSem.status === 401, "GET /consultas sem cookie responde 401 (recebeu " + rConsultasSem.status + ")");

    const rOperadoresSem = await req("GET", "/operadores");
    ok(rOperadoresSem.status === 401, "GET /operadores sem cookie responde 401 (recebeu " + rOperadoresSem.status + ")");

    const rIniciarSem = await req("POST", "/descargas/iniciar", { placa: PLACA_TESTE });
    ok(rIniciarSem.status === 401, "POST /descargas/iniciar sem cookie responde 401 (recebeu " + rIniciarSem.status + ")");

    console.log("");

    // ---------- LOGIN ----------
    console.log("== Login ==");

    const senhaErrada = await login("operacao", "senha-errada-de-teste");
    ok(senhaErrada.ok === false && senhaErrada.status === 401,
        "senha errada responde 401 (recebeu " + senhaErrada.status + ")");

    const loginOperacao = await login("operacao", SENHA_OPERACAO);
    ok(loginOperacao.ok, "login operacao devolve cookie (HTTP " + loginOperacao.status + ")");
    ok(sessao.operacao && sessao.operacao.indexOf("sessao=") === 0,
        "cookie de sessao capturado");

    const loginLideranca = await login("lideranca", SENHA_LIDERANCA);
    ok(loginLideranca.ok, "login lideranca devolve cookie (HTTP " + loginLideranca.status + ")");

    if (!loginOperacao.ok || !loginLideranca.ok) {
        console.log("\nSem os dois cookies nao da para continuar.");
        return;
    }

    console.log("");

    // ---------- AUTORIZACAO POR NIVEL ----------
    console.log("== Autorizacao por nivel ==");

    const rConsultasOperacao = await req("GET", "/consultas", null, "operacao");
    ok(rConsultasOperacao.status === 403,
        "operacao em /consultas responde 403 (recebeu " + rConsultasOperacao.status + ")");

    const rConsultasLideranca = await req("GET", "/consultas", null, "lideranca");
    ok(rConsultasLideranca.status === 200,
        "lideranca em /consultas responde 200 (recebeu " + rConsultasLideranca.status + ")");

    const rExportOperacao = await req("GET", "/exportar", null, "operacao");
    ok(rExportOperacao.status === 403,
        "operacao em /exportar responde 403 (recebeu " + rExportOperacao.status + ")");

    const rExportLideranca = await req("GET", "/exportar", null, "lideranca");
    ok(rExportLideranca.status === 200 && rExportLideranca.dados.bytes > 0,
        "lideranca em /exportar recebe xlsx (" + (rExportLideranca.dados.bytes || 0) + " bytes)");

    console.log("");

    // ---------- PREPARO ----------
    console.log("== Preparo ==");

    const rOperadores = await req("GET", "/operadores", null, "operacao");
    ok(rOperadores.status === 200, "GET /operadores com sessao responde 200");

    if (!Array.isArray(rOperadores.dados) || rOperadores.dados.length === 0) {
        console.log("\nSem operador ativo nao da para testar. Rode a carga de cadastros.");
        return;
    }

    operadorId = rOperadores.dados[0]._id;
    console.log("  usando operador: " + rOperadores.dados[0].nome);

    const rIndustrias = await req("GET", "/industrias", null, "operacao");
    ok(rIndustrias.status === 200, "GET /industrias com sessao responde 200");

    if (!Array.isArray(rIndustrias.dados) || rIndustrias.dados.length === 0) {
        console.log("\nSem industria nao da para testar.");
        return;
    }

    industriaNome = rIndustrias.dados[0].nome;
    console.log("  usando industria: " + industriaNome + "\n");

    // ---------- PLACA INVALIDA ----------
    console.log("== Placa invalida ==");

    const rPlacaRuim = await req("POST", "/descargas/iniciar", {
        operador: operadorId,
        placa: "XX",
        industriaNome: industriaNome
    }, "operacao");

    ok(rPlacaRuim.status === 400,
        "placa invalida responde 400 (recebeu " + rPlacaRuim.status + ")\n");

    // ---------- INICIO ----------
    console.log("== Iniciar descarga ==");

    const rInicio = await req("POST", "/descargas/iniciar", {
        operador: operadorId,
        placa: "tst-1a23",
        industriaNome: industriaNome.toLowerCase()
    }, "operacao");

    ok(rInicio.status === 201, "inicio responde 201 (recebeu " + rInicio.status + ")");

    if (rInicio.status !== 201) {
        console.log(JSON.stringify(rInicio.dados, null, 2));
        return;
    }

    descargaId = rInicio.dados.dados._id;

    ok(rInicio.dados.dados.placa === PLACA_TESTE,
        "placa normalizada para " + PLACA_TESTE + " (gravou " + rInicio.dados.dados.placa + ")");
    ok(rInicio.dados.dados.status === "em_andamento", "status em_andamento");
    ok(!!rInicio.dados.dados.operadorNome, "operadorNome copiado na descarga");
    ok(rInicio.dados.dados.industriaNome === industriaNome,
        "industriaNome com o nome oficial da colecao");
    ok(rInicio.dados.dados.fim === null, "fim nulo no inicio");

    console.log("");

    // ---------- DUPLICIDADE ----------
    console.log("== Bloqueio de duplicidade ==");

    const rDuplicada = await req("POST", "/descargas/iniciar", {
        operador: operadorId,
        placa: PLACA_TESTE,
        industriaNome: industriaNome
    }, "operacao");

    ok(rDuplicada.status === 409,
        "mesma placa em andamento responde 409 (recebeu " + rDuplicada.status + ")");
    ok(rDuplicada.dados && rDuplicada.dados.dados &&
        rDuplicada.dados.dados._id === descargaId,
        "409 devolve a descarga ja aberta");

    console.log("");

    // ---------- FINALIZAR ----------
    console.log("== Finalizar ==");

    await new Promise(function (r) {
        setTimeout(r, 2000);
    });

    const rFim = await req("PATCH", "/descargas/" + descargaId + "/finalizar", {
        observacao: "teste automatizado"
    }, "operacao");

    ok(rFim.status === 200, "finalizar responde 200 (recebeu " + rFim.status + ")");

    if (rFim.status === 200) {
        const d = rFim.dados.dados;

        ok(d.status === "finalizado", "status finalizado");
        ok(d.fim !== null, "fim preenchido pelo servidor");
        ok(new Date(d.fim).getTime() > new Date(d.inicio).getTime(),
            "fim posterior ao inicio");
        ok(typeof d.duracaoMin === "number",
            "duracaoMin calculada (" + d.duracaoMin + " min — 2s de teste arredonda para 0)");
        ok(d.observacao === "teste automatizado", "observacao gravada");
    }

    console.log("");

    // ---------- FINALIZAR DE NOVO ----------
    console.log("== Finalizar duas vezes ==");

    const rFimDeNovo = await req("PATCH", "/descargas/" + descargaId + "/finalizar", {}, "operacao");
    ok(rFimDeNovo.status === 409,
        "finalizar de novo responde 409 (recebeu " + rFimDeNovo.status + ")\n");

    // ---------- REABRIR A MESMA PLACA ----------
    console.log("== Reabrir a mesma placa ==");

    const rReabre = await req("POST", "/descargas/iniciar", {
        operador: operadorId,
        placa: PLACA_TESTE,
        industriaNome: industriaNome
    }, "operacao");

    ok(rReabre.status === 201,
        "placa liberada apos finalizar responde 201 (recebeu " + rReabre.status + ")");

    if (rReabre.status === 201) {
        await req("PATCH", "/descargas/" + rReabre.dados.dados._id + "/finalizar", {
            observacao: "limpeza do teste"
        }, "operacao");
    }

    console.log("");

    // ---------- LISTAGEM ----------
    console.log("== Listagem ==");

    const rLista = await req("GET", "/descargas?placa=" + PLACA_TESTE, null, "operacao");
    ok(rLista.status === 200, "GET /descargas?placa responde 200");
    ok(Array.isArray(rLista.dados) && rLista.dados.length === 2,
        "2 descargas da placa de teste (recebeu " +
        (Array.isArray(rLista.dados) ? rLista.dados.length : "?") + ")");

    const rFinalizadas = await req(
        "GET",
        "/descargas?status=finalizado&placa=" + PLACA_TESTE,
        null,
        "operacao"
    );
    ok(Array.isArray(rFinalizadas.dados) && rFinalizadas.dados.length === 2,
        "filtro status=finalizado devolve 2 (recebeu " +
        (Array.isArray(rFinalizadas.dados) ? rFinalizadas.dados.length : "?") + ")");

    console.log("");

    // ---------- EXPORT DE DESCARGAS ----------
    console.log("== Export de descargas ==");

    const rExportDescOperacao = await req(
        "GET",
        "/descargas/export?placa=" + PLACA_TESTE,
        null,
        "operacao"
    );
    ok(rExportDescOperacao.status === 403,
        "operacao em /descargas/export responde 403 (recebeu " + rExportDescOperacao.status + ")");

    const rExportDescLideranca = await req(
        "GET",
        "/descargas/export?placa=" + PLACA_TESTE,
        null,
        "lideranca"
    );
    ok(rExportDescLideranca.status === 200 && rExportDescLideranca.dados.bytes > 0,
        "lideranca recebe xlsx de descargas (" +
        (rExportDescLideranca.dados.bytes || 0) + " bytes)");

    console.log("");

    // ---------- RESUMO ----------
    console.log("== Resumo da home ==");

    const rResumo = await req("GET", "/resumo", null, "operacao");
    ok(rResumo.status === 200, "GET /resumo responde 200");
    ok(rResumo.dados.descargasHoje >= 1,
        "descargasHoje >= 1 (recebeu " + rResumo.dados.descargasHoje + ")");
    ok(rResumo.dados.descargasAbertas === 0,
        "descargasAbertas zerado no fim (recebeu " + rResumo.dados.descargasAbertas + ")");

    console.log("");

    // ---------- LOGOUT ----------
    console.log("== Logout ==");

    const rLogout = await req("POST", "/logout", {}, "operacao");
    ok(rLogout.status === 200, "POST /logout responde 200");

    const rAposLogout = await req("GET", "/descargas", null, "operacao");
    ok(rAposLogout.status === 200,
        "cookie reenviado a mao continua valido (sessao sem estado) — recebeu " +
        rAposLogout.status + ", esperado 200");

    console.log("");

    // ---------- LIMPEZA FINAL ----------
    console.log("== Limpeza final ==");

    try {
        const removidos = await limparPlacaTeste();
        console.log("  " + removidos + " registro(s) da placa " + PLACA_TESTE + " removido(s)");
    } catch (erro) {
        console.log("  Falha na limpeza: " + erro.message);
    }

    console.log("\nFim dos testes. Codigo de saida: " + (process.exitCode || 0));
}

executar()
    .catch(function (erro) {
        console.error("\nErro ao rodar os testes:");
        console.error(erro);
        process.exit(1);
    })
    .finally(async function () {
        try {
            if (mongoose.connection.readyState !== 0) {
                await mongoose.disconnect();
            }
        } catch (e) {
            // ignora
        }
    });