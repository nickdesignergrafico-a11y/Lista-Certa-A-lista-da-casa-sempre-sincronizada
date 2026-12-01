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

function jsonResponse(statusCode: number, payload: unknown) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(payload),
  };
}

export const handler = async (event: {
  httpMethod?: string;
  body?: string | null;
}) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Método não permitido." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return jsonResponse(503, {
      error: "Chave da API Gemini não configurada no servidor.",
    });
  }

  let parsedBody: { items?: unknown } | null = null;
  try {
    parsedBody = event.body ? JSON.parse(event.body) : null;
  } catch {
    return jsonResponse(400, { error: "JSON inválido." });
  }

  const rawItems = parsedBody?.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return jsonResponse(400, { error: "Envie ao menos um produto para categorizar." });
  }

  if (rawItems.length > 100) {
    return jsonResponse(400, { error: "Máximo de 100 produtos por solicitação." });
  }

  const sanitizedItems: CategorizeInputItem[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== "object" || typeof (item as CategorizeInputItem).name !== "string") {
      return jsonResponse(400, { error: "Todos os itens precisam ter um nome válido." });
    }
    const typed = item as CategorizeInputItem;
    if (!typed.name.trim()) {
      return jsonResponse(400, { error: "Todos os itens precisam ter um nome válido." });
    }
    sanitizedItems.push({
      name: typed.name.trim().slice(0, 160),
      brand: typeof typed.brand === "string" ? typed.brand.trim().slice(0, 80) : undefined,
      barcode: typeof typed.barcode === "string" ? typed.barcode.trim().slice(0, 40) : undefined,
      rawCategory:
        typeof typed.rawCategory === "string" ? typed.rawCategory.trim().slice(0, 200) : undefined,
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

    const formattedList = sanitizedItems
      .map((item, idx) => {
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
      response = await generateWithModel("gemini-4-hydrogen", ThinkingLevel.LOW);
    } catch (primaryErr: unknown) {
      const primaryStatus = (primaryErr as { status?: number })?.status;
      if (primaryStatus === 429 || primaryStatus === 503) {
        response = await generateWithModel("gemini-3.1-flash-lite", ThinkingLevel.MINIMAL);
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

    const resolvedMap = new Map<number, { category: ValidCategory; unitType: ValidUnitType }>();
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
            const normalizedUnit: ValidUnitType =
              typeof entry.unitType === "string" && entry.unitType.trim().toLowerCase() === "kg"
                ? "kg"
                : "unit";
            resolvedMap.set(entry.index, { category: validCat, unitType: normalizedUnit });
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

    return jsonResponse(200, { results });
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    console.error("Netlify Gemini categorize error:", status);
    return jsonResponse(status === 429 ? 429 : 502, {
      error: "Não foi possível conectar à IA no momento.",
    });
  }
};
