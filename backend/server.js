// DELETE /movimentos/:id
app.delete("/movimentos/:id", exigirSessao("operacao", "lideranca"), async (req, res) => {
    try {
        const movimento = await Movimento.findById(req.params.id);

        if (!movimento) {
            return res.status(404).json({
                sucesso: false,
                erro: "Viagem não encontrada"
            });
        }

        // A viagem só pode ser excluída antes da Saída ser registrada
        // (statusEtapa 4 em diante significa caminhão já saiu do CDD).
        if (req.sessao.nivel !== "lideranca" && movimento.statusEtapa >= 4) {
            console.log(
                "🗑️ Exclusão negada: " + movimento.motorista +
                " (" + movimento.placa + ") já teve saída registrada, etapa " +
                movimento.statusEtapa
            );

            return res.status(403).json({
                sucesso: false,
                erro: "A viagem já teve a saída registrada e não pode mais ser excluída."
            });
        }

        await Movimento.deleteOne({ _id: movimento._id });

        console.log(
            "🗑️ Viagem excluída por " + req.sessao.nivel + ": " +
            movimento.motorista + " (" + movimento.placa + ") CDD " + movimento.cdd
        );

        res.json({
            sucesso: true,
            dados: { _id: movimento._id }
        });
    } catch (erro) {
        res.status(500).json({
            sucesso: false,
            erro: erro.message
        });
    }
});