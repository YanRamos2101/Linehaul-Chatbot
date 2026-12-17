const mongoose = require("mongoose");

const repackDespejoSchema = new mongoose.Schema({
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
    quantidade: {
        type: Number,
        required: true,
        min: 0
    },
    unidade: {
        type: String,
        required: true,
        enum: ["caixa", "unidade"]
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

module.exports = mongoose.model("RepackDespejo", repackDespejoSchema);