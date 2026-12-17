const mongoose = require("mongoose");

const ajudanteSchema = new mongoose.Schema({
    codigo: {
        type: String,
        required: true,
        unique: true,
        index: true,
        trim: true
    },
    nome: {
        type: String,
        required: true,
        trim: true
    },
    importadoEm: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("Ajudante", ajudanteSchema);