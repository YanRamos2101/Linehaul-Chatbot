const mongoose = require("mongoose");

const repackCaixaSchema = new mongoose.Schema({
    data: {
        type: Date,
        required: true,
        index: true
    },
    codigo: {
        type: String,
        trim: true,
        default: ""
    },
    produto: {
        type: String,
        required: true,
        trim: true
    },
    ajudante: {
        type: String,
        required: true,
        trim: true
    },
    turno: {
        type: String,
        required: true,
        enum: ["A", "B"]
    },
    quantidade: {
        type: Number,
        required: true,
        min: 0
    },
    criadoEm: {
        type: Date,
        default: Date.now,
        index: true
    },
    registradoPor: {
        type: String,
        default: ""
    }
});

module.exports = mongoose.model("RepackCaixa", repackCaixaSchema);