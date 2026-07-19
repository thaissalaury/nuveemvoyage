export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Cabeçalhos CORS padrão para permitir chamadas do frontend
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    // Resposta para requisições de preflight (CORS)
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    // Helper para retornar respostas JSON
    const jsonResponse = (data, status = 200) => {
      return new Response(JSON.stringify(data), {
        status,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders
        }
      });
    };

    // Helper para extrair o corpo da requisição de forma segura
    const getRequestBody = async () => {
      try {
        return await request.json();
      } catch {
        return {};
      }
    };

    // --- ROTAS DO ENCURTADOR (KV) ---

    // 1. Redirecionamento de link encurtado (GET /r/:code)
    if (path.startsWith("/r/")) {
      const code = path.split("/r/")[1];
      if (!code) {
        return new Response("Código inválido", { status: 400 });
      }

      try {
        if (!env.KV) {
          return new Response("KV binding não configurado. Verifique o arquivo wrangler.json.", { status: 500 });
        }
        
        const longUrl = await env.KV.get(code);
        if (longUrl) {
          return Response.redirect(longUrl, 302);
        } else {
          // Retorna um HTML amigável caso o link não seja encontrado (requisito do projeto)
          return new Response(`
            <!DOCTYPE html>
            <html lang="pt-BR">
            <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <title>Link Não Encontrado — NuvemVoyage</title>
              <style>
                body {
                  font-family: system-ui, sans-serif;
                  background-color: #faf9f6;
                  color: #1b1a17;
                  display: flex;
                  flex-direction: column;
                  align-items: center;
                  justify-content: center;
                  height: 100vh;
                  margin: 0;
                  text-align: center;
                }
                .container {
                  background: white;
                  padding: 40px;
                  border-radius: 16px;
                  box-shadow: 0 10px 30px rgba(0,0,0,0.05);
                  max-width: 400px;
                  border: 1px solid #e8e6df;
                }
                h1 { color: #d47a1c; font-size: 1.8rem; margin-top: 0; }
                p { color: #6e6b64; line-height: 1.5; margin-bottom: 24px; }
                a {
                  background-color: #1e5fcc;
                  color: white;
                  padding: 10px 20px;
                  text-decoration: none;
                  border-radius: 8px;
                  font-weight: 600;
                  display: inline-block;
                }
                a:hover { background-color: #164da8; }
              </style>
            </head>
            <body>
              <div class="container">
                <h1>Link Não Encontrado</h1>
                <p>O atalho solicitado não foi encontrado em nosso sistema. Pode ter sido digitado incorretamente ou expirado.</p>
                <a href="/">Voltar ao Início</a>
              </div>
            </body>
            </html>
          `, {
            status: 404,
            headers: { "Content-Type": "text/html; charset=utf-8" }
          });
        }
      } catch (err) {
        return new Response(`Erro ao buscar no KV: ${err.message}`, { status: 500 });
      }
    }

    // 2. Criar Link Encurtado (POST /api/shorten)
    if (path === "/api/shorten" && method === "POST") {
      const { longUrl, customCode } = await getRequestBody();
      
      if (!longUrl) {
        return jsonResponse({ error: "URL longa é obrigatória" }, 400);
      }

      let code = customCode ? customCode.trim() : "";
      
      // Se tiver código customizado, valida caracteres válidos
      if (code) {
        const isValid = /^[a-zA-Z0-9-_]+$/.test(code);
        if (!isValid) {
          return jsonResponse({ error: "O código customizado deve conter apenas letras, números, hífen e underline." }, 400);
        }
        
        // Verifica se já existe
        const existing = await env.KV.get(code);
        if (existing) {
          return jsonResponse({ error: "Este código de atalho já está em uso. Escolha outro." }, 400);
        }
      } else {
        // Gera um código aleatório de 6 caracteres
        code = Math.random().toString(36).substring(2, 8);
      }

      try {
        await env.KV.put(code, longUrl);
        return jsonResponse({
          success: true,
          code,
          longUrl,
          shortUrl: `${url.origin}/r/${code}`
        });
      } catch (err) {
        return jsonResponse({ error: `Erro ao salvar no KV: ${err.message}` }, 500);
      }
    }

    // --- ROTAS DO ROTEIRO (D1 DATABASE) ---

    // 3. Listar Tarefas (GET /api/todos)
    if (path === "/api/todos" && method === "GET") {
      try {
        if (!env.DB) {
          return jsonResponse({ error: "D1 database binding não configurado. Verifique o arquivo wrangler.json." }, 500);
        }
        const { results } = await env.DB.prepare("SELECT * FROM todos ORDER BY id DESC").all();
        return jsonResponse(results);
      } catch (err) {
        return jsonResponse({ error: `Erro ao buscar no D1: ${err.message}` }, 500);
      }
    }

    // 4. Adicionar Tarefa (POST /api/todos)
    if (path === "/api/todos" && method === "POST") {
      const { title } = await getRequestBody();
      if (!title) {
        return jsonResponse({ error: "O título da atividade é obrigatório" }, 400);
      }

      try {
        const info = await env.DB.prepare("INSERT INTO todos (title) VALUES (?)").bind(title.trim()).run();
        return jsonResponse({ success: true, id: info.meta.last_row_id });
      } catch (err) {
        return jsonResponse({ error: `Erro ao salvar no D1: ${err.message}` }, 500);
      }
    }

    // 5. Atualizar Tarefa (PUT /api/todos/:id)
    if (path.startsWith("/api/todos/") && method === "PUT") {
      const id = path.split("/api/todos/")[1];
      const { completed } = await getRequestBody();
      
      if (completed === undefined || (completed !== 0 && completed !== 1)) {
        return jsonResponse({ error: "Status completed (0 ou 1) inválido" }, 400);
      }

      try {
        await env.DB.prepare("UPDATE todos SET completed = ? WHERE id = ?").bind(completed, id).run();
        return jsonResponse({ success: true });
      } catch (err) {
        return jsonResponse({ error: `Erro ao atualizar no D1: ${err.message}` }, 500);
      }
    }

    // 6. Deletar Tarefa (DELETE /api/todos/:id)
    if (path.startsWith("/api/todos/") && method === "DELETE") {
      const id = path.split("/api/todos/")[1];
      
      try {
        await env.DB.prepare("DELETE FROM todos WHERE id = ?").bind(id).run();
        return jsonResponse({ success: true });
      } catch (err) {
        return jsonResponse({ error: `Erro ao excluir no D1: ${err.message}` }, 500);
      }
    }

    // --- ROTA DE GUIA TURÍSTICO (WORKERS AI) ---

    // 7. Consultar Guia IA (POST /api/explain)
    if (path === "/api/explain" && method === "POST") {
      const { term } = await getRequestBody();
      if (!term) {
        return jsonResponse({ error: "A pergunta ou termo é obrigatório" }, 400);
      }

      try {
        if (!env.AI) {
          return jsonResponse({ error: "Workers AI binding não configurado. Verifique o arquivo wrangler.json." }, 500);
        }

        const model = "@cf/meta/llama-3-8b-instruct";
        const response = await env.AI.run(model, {
          messages: [
            { 
              role: "system", 
              content: "Você é um assistente de viagem inteligente chamado NuvemVoyage. Explique o local histórico, atração turística ou dúvida de viagem enviada pelo usuário em linguagem clara, amigável e em português do Brasil. Escreva uma resposta de tamanho médio e, no final, adicione sempre 3 dicas práticas essenciais de sobrevivência/viagem para esse local usando marcadores em tópicos." 
            },
            { role: "user", content: term }
          ]
        });

        return jsonResponse({ response: response.response });
      } catch (err) {
        return jsonResponse({ error: `Erro ao chamar Workers AI: ${err.message}` }, 500);
      }
    }

    // Rota fallback para qualquer outra chamada de API não encontrada
    return jsonResponse({ error: "Rota não encontrada" }, 404);
  }
};
