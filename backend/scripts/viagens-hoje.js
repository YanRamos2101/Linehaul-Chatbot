const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, "..", "atlas.env")
});

const mongoose = require("mongoose");
const Movimento = require("../models/movimento");

const FUSO_BR_OFFSET_MS = 3 * 3600 * 1000;

function janelaUTC() {
    const agora = new Date();

    const inicio = new Date(Date.UTC(
        agora.getUTCFullYear(),
        agora.getUTCMonth(),
        agora.getUTCDate()
    ));

    return { inicio, fim: new Date(inicio.getTime() + 86400000 - 1) };
}

function janelaBRT() {
    const agora = new Date();
    const parede = new Date(agora.getTime() - FUSO_BR_OFFSET_MS);

    const inicio = new Date(
        Date.UTC(
            parede.getUTCFullYear(),
            parede.getUTCMonth(),
            parede.getUTCDate()
        ) + FUSO_BR_OFFSET_MS
    );

    return { inicio, fim: new Date(inicio.getTime() + 86400000 - 1) };
}

function fmt(data) {
    return data.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

(async function () {
    await mongoose.connect(process.env.MONGODB_URI);

    const utc = janelaUTC();
    const brt = janelaBRT();

    console.log("Janela UTC (o que o Render conta como hoje):");
    console.log("  " + fmt(utc.inicio) + "  até  " + fmt(utc.fim));

    console.log("\nJanela Brasília (o dia real da operação):");
    console.log("  " + fmt(brt.inicio) + "  até  " + fmt(brt.fim) + "\n");

    const nUTC = await Movimento.countDocuments({
        criadoEm: { $gte: utc.inicio, $lte: utc.fim }
    });

    const nBRT = await Movimento.countDocuments({
        criadoEm: { $gte: brt.inicio, $lte: brt.fim }
    });

    console.log("Render conta: " + nUTC);
    console.log("Brasília conta: " + nBRT + "\n");

    if (nUTC > nBRT) {
        console.log("Diferença de " + (nUTC - nBRT) +
            " viagem(ns) na madrugada de ontem:\n");

        const extras = await Movimento.find({
            criadoEm: { $gte: utc.inicio, $lt: brt.inicio }
        }).select("motorista placa cdd nf statusEtapa criadoEm");

        extras.forEach(function (d) {
            console.log("  " + fmt(d.criadoEm) +
                "  " + (d.motorista || "-") +
                "  " + (d.placa || "-") +
                "  CDD " + (d.cdd || "-") +
                "  etapa " + d.statusEtapa);
        });
    } else {
        console.log("As duas janelas contam o mesmo. O fuso não é a causa.");
    }

    await mongoose.disconnect();
})().catch(function (erro) {
    console.error(erro);
    process.exit(1);
});