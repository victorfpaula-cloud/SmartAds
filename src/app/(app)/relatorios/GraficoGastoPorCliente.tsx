"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

const formatarReais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Gráfico de barras do gasto por cliente. Fica em arquivo próprio para a biblioteca de gráficos
 * (cerca de 100 kB) só carregar quando a tela precisa dele. */
export default function GraficoGastoPorCliente({ dados }: { dados: { cliente: string; gasto: number }[] }) {
  return (
          <ResponsiveContainer width="100%" height={Math.max(160, dados.length * 44)}>
            <BarChart data={dados} layout="vertical" margin={{ left: 8, right: 24 }}>
              <CartesianGrid horizontal={false} stroke="rgba(128,136,170,0.22)" />
              <XAxis type="number" tick={{ fill: "#6b7396", fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="cliente"
                width={110}
                tick={{ fill: "#6b7396", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(valor: number) => formatarReais(valor)}
                contentStyle={{ background: "rgb(var(--ink-850))", border: "1px solid rgba(128,136,170,0.3)", color: "rgb(var(--n-200))", borderRadius: 8, fontSize: 12 }}
                labelStyle={{ color: "rgb(var(--n-200))" }}
                cursor={{ fill: "rgba(128,136,170,0.12)" }}
              />
              <Bar dataKey="gasto" fill="#6366f1" radius={[0, 4, 4, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
  );
}
