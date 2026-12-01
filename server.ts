import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const VALID_CATEGORIES = [
  "mercearia",
  "hortifruti",
  "limpeza",
  "higiene",
  "carnes",
  "bebidas",
  "outros",
] as const;

type ValidCategory = (typeof VALID_CATEGORIES)[number];
const VALID_CATEGORY_SET = new Set<string>(VALID_CATEGORIES);

const VALID_UNIT_TYPES = ["unit", "kg"] as const;
type ValidUnitType = (typeof VALID_UNIT_TYPES)[number];

interface CategorizeInputItem {
  name: string;
  brand?: string;
  barcode?: string;
  rawCategory?: string;
}

const SYSTEM_INSTRUCTION = `Você é um assistente especialista em supermercados brasileiros que classifica cada produto em exatamente UMA das 7 categorias e define o tipo de medida ideal ("unit" ou "kg"):

CATEGORIAS:
- "mercearia": alimentos secos, grãos, massas, farinhas, óleos de cozinha e azeites (ex: óleo de soja, óleo de canola, óleo de girassol, azeite de oliva), vinagre, temperos secos, molhos, enlatados, biscoitos, chocolates, doces, cereais, café em pó/grão/cápsula, pão, torrada, bolo, ovos, leite condensado, creme de leite, açúcar, sal, arroz, feijão, macarrão, maionese, ketchup, achocolatado em pó (Nescau, Toddy).
- "hortifruti": frutas frescas, verduras, legumes, hortaliças, temperos frescos (cheiro-verde, salsinha, cebolinha, alho, cebola), batata, tomate, banana, maçã, laranja, limão, alface, cenoura.
- "limpeza": detergente, sabão em pó, sabão líquido para roupas, sabão em barra para lavar louça/roupa, amaciante, água sanitária, desinfetante, álcool de limpeza, multiuso, esponja, palha de aço, pano de chão, saco de lixo, limpa-vidros, lustra-móveis, inseticida.
- "higiene": sabonete (em barra ou líquido corporal), shampoo, condicionador, creme para pentear, creme dental, pasta de dente, escova de dente, fio dental, enxaguante bucal, desodorante, papel higiênico, absorvente, fralda, lenço umedecido, algodão, cotonete, lâmina/aparelho de barbear, hidratante, protetor solar, perfume.
- "carnes": carne bovina (picanha, alcatra, patinho, carne moída, bife), frango, peito de frango, carne suína, peixes, frutos do mar, linguiça, salsicha, bacon, presunto, queijo fatiado (muçarela, prato, minas, coalho), mortadela, peito de peru, salame, hambúrguer, nuggets, frios em geral, manteiga, margarina, requeijão, iogurte de pote.
- "bebidas": água mineral, água com gás, refrigerante (Coca-Cola, Guaraná, Fanta, Sprite, Pepsi, etc.), suco, néctar, cerveja, vinho, destilados, energético, chá pronto, café pronto, leite (integral, desnatado, semidesnatado, vegetal), achocolatado pronto de caixinha, bebida láctea, isotônico, água de coco.
- "outros": pilhas, lâmpadas, carvão, descartáveis (copos, pratos, guardanapos), papel alumínio, filme plástico, ração ou petiscos para pets, velas, fósforos, utilidades domésticas não alimentícias fora de limpeza/higiene.

TIPO DE MEDIDA ("unitType": "unit" ou "kg"):
- "kg": verduras, legumes e frutas vendidos por peso/a granel em supermercados brasileiros (ex: cenoura, batata, tomate, cebola, alho, banana, maçã, laranja, limão, mamão, manga, uva, chuchu, abobrinha, beterraba, mandioca, pimentão, pepino, batata-doce, pera, melão, melancia em pedaço) E carnes/frios a granel (ex: carne moída, alcatra, patinho, picanha, peito de frango, queijo fatiado, presunto fatiado, mortadela) quando não indicarem pacote/bandeja/unidade.
- "unit": verduras e hortaliças vendidas por unidade, cabeça ou maço (ex: alface, couve, rúcula, agrião, espinafre, cheiro-verde, salsinha, cebolinha, coentro, hortelã, brócolis, couve-flor, repolho, abacaxi, coco verde) E todos os produtos industrializados, embalados, engarrafados ou em pacote/caixa/lata (ex: arroz, feijão, óleo, refrigerante, leite, sabonete, detergente, bandeja de ovos, bandeja de morango, pacote de batata).
- Se o nome do item indicar explicitamente peso (ex: "500g", "1kg", "2 kg") como produto a granel, prefira "kg"; se indicar embalagem fechada ou unidade (ex: "un", "maço", "cabeça", "pct", "pacote", "bandeja", "lata", "garrafa", "caixa"), prefira "unit".

REGRAS CRÍTICAS DE PRECISÃO:
1. Confie sempre no NOME real do produto acima de qualquer tag genérica. Por exemplo, "Óleo de soja" ou "Azeite" é SEMPRE "mercearia" + "unit" (mesmo se houver tags como "plant-based-foods-and-beverages").
2. "Refrigerante", "Suco", "Cerveja", "Água", "Leite" são SEMPRE "bebidas" + "unit".
3. "Sabonete", "Shampoo", "Pasta de dente", "Papel higiênico", "Desodorante" são SEMPRE "higiene" + "unit".
4. Preserve exatamente o índice numérico [idx] de cada item da entrada.`;

const RESPONSE_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const categoryResponseCache = new Map<
  string,
  { category: ValidCategory; unitType: ValidUnitType; expiresAt: number }
>();

function buildCacheKey(item: CategorizeInputItem): string {
  return [
    item.name.toLowerCase(),
    (item.brand || "").toLowerCase(),
    (item.rawCategory || "").toLowerCase(),
  ].join("|");
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: unknown;
  const delays = [1000, 2200, 4000];
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isTransient = status === 429 || status === 500 || status === 503 || status === 504;
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt] ?? 3000));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "1mb" }));

  app.post("/api/categorize", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
      return res.status(503).json({
        error: "Chave da API Gemini não configurada. Configure GEMINI_API_KEY em Settings > Secrets.",
      });
    }

    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return res.status(400).json({ error: "Envie ao menos um produto para categorizar." });
    }

    if (rawItems.length > 100) {
      return res.status(400).json({ error: "Máximo de 100 produtos por solicitação." });
    }

    const sanitizedItems: CategorizeInputItem[] = [];
    for (const item of rawItems) {
      if (!item || typeof item.name !== "string" || !item.name.trim()) {
        return res.status(400).json({ error: "Todos os itens precisam ter um nome válido." });
      }
      sanitizedItems.push({
        name: item.name.trim().slice(0, 160),
        brand: typeof item.brand === "string" ? item.brand.trim().slice(0, 80) : undefined,
        barcode: typeof item.barcode === "string" ? item.barcode.trim().slice(0, 40) : undefined,
        rawCategory: typeof item.rawCategory === "string" ? item.rawCategory.trim().slice(0, 200) : undefined,
      });
    }

    const now = Date.now();
    const resolvedFromCache = new Map<number, { category: ValidCategory; unitType: ValidUnitType }>();
    const uncachedIndices: number[] = [];

    sanitizedItems.forEach((item, idx) => {
      const cached = categoryResponseCache.get(buildCacheKey(item));
      if (cached && cached.expiresAt > now) {
        resolvedFromCache.set(idx, { category: cached.category, unitType: cached.unitType });
      } else {
        uncachedIndices.push(idx);
      }
    });

    if (uncachedIndices.length === 0) {
      return res.json({
        results: sanitizedItems.map((_, idx) => {
          const hit = resolvedFromCache.get(idx);
          return {
            index: idx,
            category: hit?.category ?? "outros",
            unitType: hit?.unitType ?? "unit",
          };
        }),
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const formattedList = uncachedIndices
        .map((idx) => {
          const item = sanitizedItems[idx];
          const parts = [`[${idx}] Produto: "${item.name}"`];
          if (item.brand) parts.push(`Marca: "${item.brand}"`);
          if (item.barcode) parts.push(`Código: "${item.barcode}"`);
          if (item.rawCategory) parts.push(`Tags: "${item.rawCategory}"`);
          return parts.join(" | ");
        })
        .join("\n");

      const generateWithModel = (model: string, thinkingLevel: ThinkingLevel) =>
        ai.models.generateContent({
          model,
          contents: `Classifique os seguintes produtos nas categorias permitidas e defina "unit" ou "kg", devolvendo exatamente o índice [idx] de cada item:\n\n${formattedList}`,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: {
                    type: Type.INTEGER,
                    description: "Índice numérico do produto exatamente como aparece entre colchetes na entrada.",
                  },
                  category: {
                    type: Type.STRING,
                    enum: [...VALID_CATEGORIES],
                    description:
                      "Um dos IDs válidos: mercearia, hortifruti, limpeza, higiene, carnes, bebidas ou outros.",
                  },
                  unitType: {
                    type: Type.STRING,
                    enum: [...VALID_UNIT_TYPES],
                    description:
                      "Medida padrão de venda no supermercado brasileiro: 'kg' (por peso) ou 'unit' (por unidade/maço/pacote).",
                  },
                },
                required: ["index", "category", "unitType"],
              },
            },
          },
        });

      let response;
      try {
        response = await callGeminiWithRetry(
          () => generateWithModel("gemini-4-hydrogen", ThinkingLevel.LOW),
          2
        );
      } catch (primaryErr: unknown) {
        const primaryStatus = (primaryErr as { status?: number })?.status;
        if (primaryStatus === 429 || primaryStatus === 503) {
          response = await callGeminiWithRetry(
            () => generateWithModel("gemini-3.1-flash-lite", ThinkingLevel.MINIMAL),
            1
          );
        } else {
          throw primaryErr;
        }
      }

      const jsonText = (response.text ?? "[]").trim();
      const parsed = JSON.parse(jsonText) as Array<{
        index: number;
        category: string;
        unitType?: string;
      }>;

      const resolvedMap = new Map<number, { category: ValidCategory; unitType: ValidUnitType }>(
        resolvedFromCache
      );
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (
            typeof entry?.index === "number" &&
            Number.isInteger(entry.index) &&
            entry.index >= 0 &&
            entry.index < sanitizedItems.length &&
            typeof entry?.category === "string"
          ) {
            const normalized = entry.category.trim().toLowerCase();
            if (VALID_CATEGORY_SET.has(normalized)) {
              const validCat = normalized as ValidCategory;
              const normalizedUnit =
                typeof entry.unitType === "string" && entry.unitType.trim().toLowerCase() === "kg"
                  ? "kg"
                  : "unit";
              resolvedMap.set(entry.index, { category: validCat, unitType: normalizedUnit });
              const sourceItem = sanitizedItems[entry.index];
              if (sourceItem) {
                categoryResponseCache.set(buildCacheKey(sourceItem), {
                  category: validCat,
                  unitType: normalizedUnit,
                  expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS,
                });
              }
            }
          }
        }
      }

      const results = sanitizedItems.map((_, idx) => {
        const resolved = resolvedMap.get(idx);
        return {
          index: idx,
          category: resolved?.category ?? "outros",
          unitType: resolved?.unitType ?? "unit",
        };
      });

      return res.json({ results });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      const message = err instanceof Error ? err.message : "Erro ao classificar produtos com IA.";
      console.error("Gemini categorize error:", status, message);

      if (status === 403 || status === 400) {
        return res.status(status).json({
          error: "Verifique a chave da API Gemini em Settings > Secrets.",
        });
      }
      if (status === 429) {
        return res.status(429).json({
          error: "Limite de requisições da IA atingido no momento. Tente novamente em instantes.",
        });
      }
      return res.status(502).json({
        error: "Não foi possível conectar à IA para classificar os produtos.",
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
