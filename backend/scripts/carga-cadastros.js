const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, "..", "atlas.env")
});

const mongoose = require("mongoose");

const Operador = require("../models/operador");
const Industria = require("../models/industria");

const dados = require("../data/cadastros.json");

function normalizar(texto) {
    return String(texto)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();
}

async function carregar(Modelo, lista, rotulo) {
    let criados = 0;
    let atualizados = 0;
    const falhas = [];

    for (const item of lista) {
        const nome = String(item.nome || "").trim();

        if (!nome) {
            console.warn(`⚠️  ${rotulo} sem nome ignorado`);
            continue;
        }

        const registro = Object.assign({}, item, {
            nome: nome,
            nomeNormalizado: normalizar(nome)
        });

        if (registro.turno) {
            registro.turno = String(registro.turno).trim().toUpperCase();
        }

        try {
            const filtro = { nomeNormalizado: registro.nomeNormalizado };
            const existente = await Modelo.findOne(filtro);

            if (existente) {
                await Modelo.updateOne(filtro, { $set: registro });
                atualizados++;
                console.log(`↻ ${rotulo} atualizado: ${registro.nome}`);
            } else {
                await Modelo.create(registro);
                criados++;
                console.log(`+ ${rotulo} criado: ${registro.nome}`);
            }
        } catch (erro) {
            falhas.push({ nome: registro.nome, motivo: erro.message });
            console.error(`❌ ${rotulo} falhou: ${registro.nome} -> ${erro.message}`);
        }
    }

    console.log(`✅ ${rotulo}: ${criados} criados, ${atualizados} atualizados, ${falhas.length} falhas`);

    return falhas;
}

async function executar() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("✅ Mongo conectado");

        const falhasOperador = await carregar(
            Operador,
            dados.operadores || [],
            "Operador"
        );

        const falhasIndustria = await carregar(
            Industria,
            dados.industrias || [],
            "Industria"
        );

        const totalFalhas = falhasOperador.length + falhasIndustria.length;

        if (totalFalhas > 0) {
            console.log("⚠️  Registros que falharam:");
            falhasOperador.concat(falhasIndustria).forEach(function (f) {
                console.log(`   - ${f.nome}: ${f.motivo}`);
            });
        }

        await mongoose.disconnect();
        process.exit(totalFalhas > 0 ? 1 : 0);
    } catch (erro) {
        console.error("❌ Erro na carga:");
        console.error(erro);
        process.exit(1);
    }
}

executar();