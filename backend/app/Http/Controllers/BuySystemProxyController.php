<?php

namespace App\Http\Controllers;

use App\Services\BuySystemApiException;
use App\Services\BuySystemClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;
use Illuminate\Support\Str;
use RuntimeException;

class BuySystemProxyController extends Controller
{
    private const ONLINE_BLOCK_FALLBACK_MSG = 'Ingressos indisponível no momento!';

    /** @var array<string, string|null> */
    private array $onlineBlockCache = [];

    public function __construct(private readonly BuySystemClient $client) {}

    // =========================================================================
    // 03 - CATÁLOGO (V2)
    // =========================================================================

    public function events(Request $request): JsonResponse
    {
        $query = array_filter([
            'pdv_id' => $request->query('pdv_id', config('buysystem.pdv_id')),
        ]);

        $suffix = $query !== [] ? '?'.http_build_query($query) : '';
        $candidates = [
            '/eventos'.$suffix,
            '/eventos/listar'.$suffix,
        ];

        return $this->handle(fn () => $this->client->firstSuccessfulGet($candidates));
    }

    public function eventDetail(Request $request, string $eventId): JsonResponse
    {
        $query = array_filter([
            // API BuySystem V2 espera `evento_id` no endpoint /eventos/detalhar
            'evento_id' => $eventId,
            'pdv_id' => $request->query('pdv_id', config('buysystem.pdv_id')),
        ]);

        $suffix = '?'.http_build_query($query);
        return $this->handle(function () use ($suffix, $eventId, $query) {
            $detail = $this->client->get('/eventos/detalhar'.$suffix);
            $event = $this->extractEventDetailPayload($detail);

            if (!is_array($event)) {
                return $detail;
            }

            if (!$this->eventNeedsListFallback($event)) {
                return $detail;
            }

            $listQuery = array_filter([
                'pdv_id' => $query['pdv_id'] ?? config('buysystem.pdv_id'),
            ]);
            $listSuffix = $listQuery !== [] ? '?'.http_build_query($listQuery) : '';
            $listCandidates = [
                '/eventos'.$listSuffix,
                '/eventos/listar'.$listSuffix,
            ];
            $listResponse = $this->client->firstSuccessfulGet($listCandidates);
            $fromList = $this->findEventInListResponse($listResponse, $eventId, $event);

            if (!is_array($fromList)) {
                return $detail;
            }

            $merged = $event;
            if ($this->isMissingEventCapacity($event) && !$this->isMissingEventCapacity($fromList)) {
                $merged['capacidade_total'] = $fromList['capacidade_total'] ?? ($fromList['estatisticas']['capacidade_total'] ?? null);
                $merged['vendidos_total'] = $fromList['vendidos_total'] ?? ($fromList['estatisticas']['vendidos_total'] ?? null);
                if (isset($fromList['estatisticas']) && is_array($fromList['estatisticas'])) {
                    $merged['estatisticas'] = array_merge($merged['estatisticas'] ?? [], $fromList['estatisticas']);
                }
            }
            if ($this->isMissingEventTime($event) && !$this->isMissingEventTime($fromList)) {
                if (isset($fromList['horario_inicio'])) $merged['horario_inicio'] = $fromList['horario_inicio'];
                if (isset($fromList['hora_inicio'])) $merged['hora_inicio'] = $fromList['hora_inicio'];
                if (isset($fromList['hora'])) $merged['hora'] = $fromList['hora'];
                if (isset($fromList['horario'])) $merged['horario'] = $fromList['horario'];
            }
            if ($this->isMissingEventDate($event) && !$this->isMissingEventDate($fromList)) {
                if (isset($fromList['data_inicio'])) $merged['data_inicio'] = $fromList['data_inicio'];
                if (isset($fromList['data'])) $merged['data'] = $fromList['data'];
                if (isset($fromList['data_evento'])) $merged['data_evento'] = $fromList['data_evento'];
                if (isset($fromList['date'])) $merged['date'] = $fromList['date'];
            }
            if ($this->isMissingEventLocation($event) && !$this->isMissingEventLocation($fromList)) {
                if (isset($fromList['local'])) $merged['local'] = $fromList['local'];
                if (isset($fromList['localizacao'])) $merged['localizacao'] = $fromList['localizacao'];
                if (isset($fromList['location'])) $merged['location'] = $fromList['location'];
                if (isset($fromList['endereco'])) $merged['endereco'] = $fromList['endereco'];
                if (isset($fromList['cidade'])) $merged['cidade'] = $fromList['cidade'];
                if (isset($fromList['uf'])) $merged['uf'] = $fromList['uf'];
            }

            if (array_key_exists('data', $detail) && is_array($detail['data'])) {
                $detail['data'] = $merged;
                return $detail;
            }

            return $merged;
        });
    }

    public function eventSessions(Request $request, string $eventId): JsonResponse
    {
        // Mantém candidatos V1 como fallback até confirmar estrutura V2 de sessões
        $pdvId = $this->resolvePdvId($request);
        $candidates = [
            "/eventos/{$pdvId}/{$eventId}/setores",
            "/eventos/{$pdvId}/{$eventId}/horarios",
            "/eventos/{$pdvId}/{$eventId}/sessoes",
            "/setores/{$pdvId}/{$eventId}",
        ];

        return $this->handle(fn () => $this->client->firstSuccessfulGet($candidates));
    }

    public function eventTickets(Request $request, string $eventId): JsonResponse
    {
        $bloqueio = $this->resolveOnlineBlockMessage($request, $eventId);
        if ($bloqueio !== null) {
            return response()->json($this->onlineBlockedTicketsPayload($bloqueio));
        }

        $query = array_filter([
            'evento_id' => $eventId,
            'pdv_id'    => $request->query('pdv_id', config('buysystem.pdv_id')),
        ]);

        $suffix = '?'.http_build_query($query);
        return $this->handle(fn () => $this->client->get('/ingressos'.$suffix));
    }

    /**
     * Proxy de imagens para evitar bloqueios/hotlink de CDNs.
     * Uso: `/api/buysystem/image?path=/685c155291c98.png`
     */
    public function image(Request $request)
    {
        $path = (string) $request->query('path', '');

        // Normaliza para iniciar com "/"
        $path = '/'.ltrim($path, '/');
        if ($path === '/' || str_contains($path, '..')) {
            return response()->json(['message' => 'Path invalido'], 422);
        }

        $host = 'img.buysystem.com.br';
        $url = 'https://'.$host.$path;

        try {
            $resp = Http::timeout(30)->get($url);
        } catch (\Throwable) {
            return response()->json(['message' => 'Falha ao buscar imagem'], 502);
        }

        $contentType = $resp->header('content-type') ?: 'application/octet-stream';

        return response($resp->body(), $resp->status(), [
            'Content-Type' => $contentType,
            'Cache-Control' => 'public, max-age=300',
        ]);
    }

    public function catalogPreload(Request $request): JsonResponse
    {
        $query = array_filter([
            'pdv_id' => $request->query('pdv_id', config('buysystem.pdv_id')),
        ]);

        $suffix = $query !== [] ? '?'.http_build_query($query) : '';
        return $this->handle(fn () => $this->client->get('/catalogo/preload'.$suffix));
    }

    // =========================================================================
    // 02 - OPERADORES
    // =========================================================================

    public function listarOperadores(): JsonResponse
    {
        return $this->handle(fn () => $this->client->get('/operadores'));
    }

    public function autenticarOperador(Request $request): JsonResponse
    {
        $request->validate([
            'email' => 'required|email',
            'senha' => 'required|string',
        ]);

        return $this->handle(fn () => $this->client->post('/operadores/autenticar', [
            'email' => $request->input('email'),
            'senha' => $request->input('senha'),
        ]));
    }

    public function sessaoOperador(Request $request): JsonResponse
    {
        $operatorSession = $this->resolveOperatorSession($request);
        return $this->handle(fn () => $this->client->get('/operadores/me', $operatorSession));
    }

    public function logoutOperador(Request $request): JsonResponse
    {
        $operatorSession = $this->resolveOperatorSession($request);
        return $this->handle(fn () => $this->client->post('/operadores/logout', [], $operatorSession));
    }

    // =========================================================================
    // 04 - CLIENTES
    // =========================================================================

    public function loginCliente(Request $request): JsonResponse
    {
        $request->validate([
            'login' => 'required|string',
            'senha' => 'required|string',
        ]);

        return $this->handle(function () use ($request) {
            try {
                $response = $this->client->post('/clientes/login', [
                    'login' => $request->input('login'),
                    'senha' => $request->input('senha'),
                ]);

                if ($response === []) {
                    throw new RuntimeException('E-mail ou senha incorretos.');
                }

                $this->abrirSessaoDoCliente($request, $response);

                return $response;
            } catch (RuntimeException) {
                throw new RuntimeException('E-mail ou senha incorretos.');
            }
        });
    }

    public function logoutCliente(Request $request): JsonResponse
    {
        $request->session()->forget('cliente_id');
        $request->session()->regenerate();

        return response()->json(['success' => true]);
    }

    /**
     * Guarda no servidor quem acabou de entrar.
     *
     * A API não emite token de cliente: ela responde o login com os dados do
     * cadastro e confia em quem chama. Como o navegador escolheria o
     * `cliente_id` que quisesse, operação em nome do cliente (cancelamento)
     * lê daqui, não do corpo da requisição.
     *
     * @param  array<string, mixed>  $response
     */
    private function abrirSessaoDoCliente(Request $request, array $response): void
    {
        $dados = is_array($response['data'] ?? null) ? $response['data'] : $response;
        $clienteId = (int) ($dados['cliente_id'] ?? $dados['id'] ?? 0);

        if ($clienteId < 1) {
            return;
        }

        $request->session()->regenerate();
        $request->session()->put('cliente_id', $clienteId);
    }

    /**
     * `cliente_id` de quem está logado, ou null quando não há sessão.
     */
    private function clienteDaSessao(Request $request): ?int
    {
        $clienteId = (int) $request->session()->get('cliente_id', 0);

        return $clienteId >= 1 ? $clienteId : null;
    }

    /**
     * Ingressos do cliente logado (BuySystem V2: /clientes/tickets ou /v2/clientes/tickets).
     */
    public function listarIngressosCliente(Request $request): JsonResponse
    {
        $request->validate([
            'cliente_id' => 'required|integer|min:1',
        ]);

        $clienteId = (int) $request->query('cliente_id');
        $suffix = '?'.http_build_query(['cliente_id' => $clienteId]);

        $baseUrl = rtrim((string) config('buysystem.base_url'), '/');
        $endsV2 = str_ends_with($baseUrl, '/v2');

        $candidates = $endsV2
            ? ["/clientes/tickets{$suffix}"]
            : [
                "/v2/clientes/tickets{$suffix}",
                "/clientes/tickets{$suffix}",
            ];

        return $this->handle(fn () => $this->client->firstSuccessfulGet($candidates));
    }

    /**
     * Cancelamento de uma compra, pedido pelo próprio cliente.
     *
     * O caminho da API se chama `/clientes/reembolso` por compatibilidade com
     * integrações antigas; reembolso é só uma das consequências possíveis, e
     * não existe em cortesia. Na interface o nome é cancelamento.
     *
     * O desfecho depende do evento, não da requisição: com cancelamento
     * automático ligado volta `concluido`; senão, `pendente` para análise.
     */
    public function solicitarCancelamento(Request $request): JsonResponse
    {
        $request->validate([
            'pagamento_id' => 'required|integer|min:1',
            'motivo' => 'required|string|max:500',
        ]);

        $clienteId = $this->clienteDaSessao($request);
        if ($clienteId === null) {
            return $this->sessaoDoClienteExpirada('Entre na sua conta novamente para pedir o cancelamento.');
        }

        $payload = [
            'cliente_id' => $clienteId,
            'pagamento_id' => (int) $request->input('pagamento_id'),
            'motivo' => trim((string) $request->input('motivo')),
        ];

        return $this->handle(
            fn () => $this->client->firstSuccessfulPost($this->caminhosDaApi('/clientes/reembolso'), $payload),
            201
        );
    }

    public function transferirIngresso(Request $request): JsonResponse
    {
        $request->validate([
            'ticket_id' => 'required|integer|min:1',
            'senha' => 'required|string',
            'destino' => 'required|string|max:150',
            'para_nome' => 'nullable|string|max:150',
        ]);

        $clienteId = $this->clienteDaSessao($request);
        if ($clienteId === null) {
            return $this->sessaoDoClienteExpirada('Entre na sua conta novamente para transferir o ingresso.');
        }

        $site = rtrim($request->getSchemeAndHttpHost(), '/');

        $payload = [
            'cliente_id' => $clienteId,
            'ticket_id' => (int) $request->input('ticket_id'),
            'senha' => (string) $request->input('senha'),
            'destino' => trim((string) $request->input('destino')),
            'para_nome' => trim((string) $request->input('para_nome', '')),
            'site_url' => $site,
            'url_cadastro' => $site.'/entrar',
        ];

        return $this->handle(
            fn () => $this->client->firstSuccessfulPost($this->caminhosDaApi('/tickets/transferir'), $payload),
            201
        );
    }

    public function cancelarTransferencia(Request $request): JsonResponse
    {
        $request->validate([
            'transferencia_id' => 'required|integer|min:1',
        ]);

        $clienteId = $this->clienteDaSessao($request);
        if ($clienteId === null) {
            return $this->sessaoDoClienteExpirada('Entre na sua conta novamente para cancelar a transferência.');
        }

        $payload = [
            'cliente_id' => $clienteId,
            'transferencia_id' => (int) $request->input('transferencia_id'),
        ];

        return $this->handle(
            fn () => $this->client->firstSuccessfulPost($this->caminhosDaApi('/tickets/transferencia/cancelar'), $payload)
        );
    }

    private function sessaoDoClienteExpirada(string $mensagem): JsonResponse
    {
        return response()->json([
            'success' => false,
            'code' => 'SESSAO_EXPIRADA',
            'message' => $mensagem,
        ], 401);
    }

    /**
     * @return array<int, string>
     */
    private function caminhosDaApi(string $caminho): array
    {
        $baseUrl = rtrim((string) config('buysystem.base_url'), '/');

        return str_ends_with($baseUrl, '/v2') ? [$caminho] : ['/v2'.$caminho, $caminho];
    }

    public function buscarClientes(Request $request): JsonResponse
    {
        $cpfInput = $request->query('cpf');
        $cpf = null;
        if ($cpfInput !== null && $cpfInput !== '') {
            $cpf = preg_match('/[A-Za-z]/', (string) $cpfInput)
                ? strtoupper(trim((string) $cpfInput))
                : preg_replace('/\D+/', '', (string) $cpfInput);
        }
        $email = $request->query('email') ? trim((string) $request->query('email')) : null;
        $nome  = $request->query('nome')  ? trim((string) $request->query('nome'))  : null;

        // Termo genérico de busca — a API BuySystem pode exigir `q` ou `busca`
        // em vez de (ou além de) `cpf` e `email` separados.
        $searchTerm = $cpf ?: $email ?: $nome;

        $query = array_filter([
            'cpf'   => $cpf,
            'email' => $email,
            'nome'  => $nome,
            'q'     => $searchTerm,
            'busca' => $searchTerm,
        ]);

        $suffix = $query !== [] ? '?'.http_build_query($query) : '';
        return $this->handle(fn () => $this->client->get('/clientes'.$suffix));
    }

    public function cadastrarCliente(Request $request): JsonResponse
    {
        $request->validate([
            'cliente_id'      => 'nullable|integer',
            'nome'            => 'required|string',
            'email'           => 'required|email',
            'cpf'             => 'required|string',
            'senha'           => 'nullable|string|min:6',
            'telefone'        => 'nullable|string',
            'cep'             => 'nullable|string',
            'numero'          => 'nullable|string',
            'complemento'     => 'nullable|string',
            'data_nascimento' => 'nullable|string',
            'estrangeiro'     => 'nullable|boolean',
            'passaporte'      => 'nullable|string',
        ]);

        $passaporteInput = strtoupper(trim((string) $request->input('passaporte')));
        $cpfRaw = (string) $request->input('cpf');
        $estrangeiro = $request->boolean('estrangeiro')
            || $passaporteInput !== ''
            || preg_match('/[A-Za-z]/', $cpfRaw) === 1;

        $documentoEstrangeiro = $passaporteInput !== ''
            ? $passaporteInput
            : strtoupper(trim($cpfRaw));

        $cpfNormalizado = $estrangeiro
            ? $documentoEstrangeiro
            : preg_replace('/\D+/', '', $cpfRaw);

        $payload = array_filter([
            'cliente_id'      => $request->filled('cliente_id') ? (int) $request->input('cliente_id') : null,
            'nome'            => $request->input('nome'),
            'email'           => $request->input('email'),
            'cpf'             => $cpfNormalizado,
            'passaporte'      => $estrangeiro ? $documentoEstrangeiro : null,
            'estrangeiro'     => $estrangeiro ? true : null,
            'senha'           => $request->filled('senha') ? $request->input('senha') : null,
            'telefone'        => $request->filled('telefone')
                                    ? preg_replace('/\D+/', '', (string) $request->input('telefone'))
                                    : null,
            'cep'             => $request->filled('cep')
                                    ? preg_replace('/\D+/', '', (string) $request->input('cep'))
                                    : null,
            'numero'          => $request->filled('numero') ? $request->input('numero') : null,
            'complemento'     => $request->filled('complemento') ? $request->input('complemento') : null,
            'data_nascimento' => $request->filled('data_nascimento') ? $request->input('data_nascimento') : null,
        ], fn ($v) => $v !== null);

        return $this->handle(fn () => $this->client->post('/clientes', $payload), 201);
    }

    // =========================================================================
    // 05 - CHECKOUT E VENDA (V2)
    // =========================================================================

    /**
     * Finalizar Checkout Site/App (sem Operator-Session — fluxo do site Vue)
     */
    public function checkout(Request $request): JsonResponse
    {
        $pagamentoMetodosPermitidos = ['debito', 'credito', 'pix', 'dinheiro', 'cortesia'];
        $pagamento = $request->input('pagamento');
        if (! is_array($pagamento)) {
            $pagamento = [];
        }
        $metodo = strtolower(trim((string) ($pagamento['metodo'] ?? '')));
        if (! in_array($metodo, $pagamentoMetodosPermitidos, true)) {
            $metodo = 'pix';
        }
        $pagamento['metodo'] = $metodo;
        // Normaliza observacoes: aceita null/ausente/string vazia — o middleware
        // ConvertEmptyStringsToNull converte "" para null antes do controller rodar.
        $pagamento['observacoes'] = (string) ($pagamento['observacoes'] ?? '');
        $request->merge(['pagamento' => $pagamento]);

        $request->validate([
            'cliente_id'      => 'required|integer',
            'evento_id'       => 'required|integer',
            'idempotency_key' => 'nullable|string',
            'itens'           => 'required|array',
            'pagamento'       => 'required|array',
            'pagamento.metodo'      => ['required', 'string', Rule::in($pagamentoMetodosPermitidos)],
            'pagamento.observacoes' => 'nullable|string',
        ]);

        $idempotencyKey = trim((string) $request->input('idempotency_key', ''));
        if ($idempotencyKey === '') {
            $idempotencyKey = sprintf(
                '%d-%d-%d-sit',
                (int) $request->input('cliente_id'),
                (int) $request->input('evento_id'),
                time()
            );
        }
        // Garante sufixo -sit para checkout de site/app
        if (! str_ends_with($idempotencyKey, '-sit')) {
            $idempotencyKey .= '-sit';
        }

        $bloqueio = $this->resolveOnlineBlockMessage($request, (string) $request->input('evento_id'));
        if ($bloqueio !== null) {
            return response()->json(['message' => $bloqueio], 422);
        }

        $traceId = (string) Str::uuid();
        $itensIn = $request->input('itens', []);
        $itensNormalized = $this->normalizeCheckoutItens(is_array($itensIn) ? $itensIn : []);
        if ($itensNormalized === []) {
            return response()->json(['message' => 'Lista de itens do checkout vazia ou inválida.'], 422);
        }

        $pagamentoPayload = $request->input('pagamento', []);
        $pagamentoPayload['observacoes'] = (string) ($pagamentoPayload['observacoes'] ?? '');

        $payload = [
            'cliente_id'      => (int) $request->input('cliente_id'),
            'evento_id'       => (int) $request->input('evento_id'),
            'idempotency_key' => $idempotencyKey,
            'itens'           => $itensNormalized,
            'pagamento'       => $pagamentoPayload,
        ];

        $pdvId = config('buysystem.pdv_id');
        if ($pdvId !== null && $pdvId !== '') {
            $payload['pdv_id'] = is_numeric($pdvId) ? (int) $pdvId : $pdvId;
        }

        $clienteId = (int) $request->input('cliente_id');

        return $this->handle(function () use ($payload, $traceId, $clienteId, $itensNormalized) {
            try {
                $response = $this->client->post('/checkout', $payload);

                if (is_array($response) && array_key_exists('success', $response) && $response['success'] === false) {
                    $msg = (string) ($response['message'] ?? 'Checkout recusado pela BuySystem.');
                    $code = isset($response['error']['code']) && is_string($response['error']['code'])
                        ? ' ['.$response['error']['code'].']'
                        : '';
                    throw new RuntimeException($msg.$code);
                }

                if ($this->checkoutResponseNeedsTicketEnrichment($response)) {
                    $response = $this->buildCheckoutResponseFromClienteTickets($clienteId, $itensNormalized);
                }

                return $response;
            } catch (\Throwable $error) {
                \Log::error('BuySystem checkout error (upstream -> proxy)', [
                    'trace_id' => $traceId,
                    'message' => $error->getMessage(),
                    'class' => get_class($error),
                ]);
                throw $error;
            }
        }, 201);
    }

    /**
     * Carrinho Stub (requer Operator-Session — uso interno/PDV)
     */
    public function carrinhoStub(Request $request): JsonResponse
    {
        $request->validate([
            'evento_id'   => 'required|integer',
            'ingresso_id' => 'required|integer',
            'lote_id'     => 'required|integer',
            'quantidade'  => 'required|integer|min:1',
        ]);

        $operatorSession = $this->resolveOperatorSession($request);
        return $this->handle(fn () => $this->client->post('/carrinhos', [
            'evento_id'   => $request->input('evento_id'),
            'ingresso_id' => $request->input('ingresso_id'),
            'lote_id'     => $request->input('lote_id'),
            'quantidade'  => $request->input('quantidade'),
        ], $operatorSession), 201);
    }

    // =========================================================================
    // 06 - TICKETS / CHECK-IN
    // =========================================================================

    public function listarTickets(Request $request): JsonResponse
    {
        $query = array_filter([
            'pagamento_id' => $request->query('pagamento_id'),
            'cpf'          => $request->query('cpf'),
            'email'        => $request->query('email'),
        ]);

        $suffix = $query !== [] ? '?'.http_build_query($query) : '';
        return $this->handle(fn () => $this->client->get('/tickets'.$suffix));
    }

    public function reimprimirTicket(Request $request): JsonResponse
    {
        $query = array_filter([
            'codigo' => $request->query('codigo'),
        ]);

        $suffix = $query !== [] ? '?'.http_build_query($query) : '';
        return $this->handle(fn () => $this->client->get('/tickets/reimprimir'.$suffix));
    }

    public function checkin(Request $request): JsonResponse
    {
        $request->validate([
            'codigo' => 'required|string',
        ]);

        return $this->handle(fn () => $this->client->post('/checkin', [
            'codigo' => $request->input('codigo'),
        ]));
    }

    // =========================================================================
    // LEGADO — mantém compatibilidade com frontend antigo
    // =========================================================================

    public function createTicketReservation(Request $request): JsonResponse
    {
        $payload = $request->all();
        $payload['pdv_id'] = $payload['pdv_id'] ?? $payload['pdvId'] ?? config('buysystem.pdv_id');

        $candidates = ['/ingressos', '/reservas', '/checkout/reservas'];
        return $this->handle(fn () => $this->client->firstSuccessfulPost($candidates, $payload), 201);
    }

    public function myTickets(Request $request): JsonResponse
    {
        $query = [];
        if ($request->filled('cpf')) {
            $query['cpf'] = preg_replace('/\D+/', '', (string) $request->query('cpf'));
        }
        if ($request->filled('email')) {
            $query['email'] = trim((string) $request->query('email'));
        }

        $suffix = $query === [] ? '' : ('?'.http_build_query($query));
        $candidates = ['/ingressos/me'.$suffix, '/ingressos'.$suffix, '/reservas/me'.$suffix];

        return $this->handle(fn () => $this->client->firstSuccessfulGet($candidates));
    }

    // =========================================================================
    // TOKEN / DIAGNÓSTICO
    // =========================================================================

    public function regenerateToken(): JsonResponse
    {
        return $this->handle(fn () => [
            'message' => 'Token BuySystem regenerado com sucesso',
            'data' => $this->client->regenerateToken(),
        ]);
    }

    public function testToken(): JsonResponse
    {
        try {
            $config = [
                'base_url' => config('buysystem.base_url'),
                'unit_token_configured' => config('buysystem.unit_token') !== '',
                'unit_token_length' => strlen((string) config('buysystem.unit_token')),
                'pdv_id' => config('buysystem.pdv_id'),
            ];

            $tokenData = $this->client->getTokenStatus();

            return response()->json([
                'success' => true,
                'config' => $config,
                'token_active' => $tokenData['has_token'],
                'token_preview' => $tokenData['token_preview'] ?? null,
                'expires_at' => $tokenData['expires_at'] ?? null,
                'expires_at_human' => isset($tokenData['expires_at_ts']) ? date('Y-m-d H:i:s', $tokenData['expires_at_ts']) : null,
            ]);
        } catch (\Throwable $e) {
            $isUnitTokenExpired = str_contains($e->getMessage(), 'BUYSYSTEM_UNIT_TOKEN expirado')
                || str_contains($e->getMessage(), 'Token inativo')
                || str_contains($e->getMessage(), 'Token UNIT inválido');

            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
                'unit_token_expired' => $isUnitTokenExpired,
                'class' => get_class($e),
                'trace' => config('app.debug') ? $e->getTraceAsString() : null,
            ], $isUnitTokenExpired ? 401 : 500);
        }
    }

    public function refreshUnitToken(Request $request): JsonResponse
    {
        try {
            $newUnitToken = $request->input('unit_token');
            if (empty($newUnitToken)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Parâmetro unit_token é obrigatório',
                    'instructions' => [
                        '1. Execute no PowerShell:',
                        '   Invoke-WebRequest -Method POST -Uri "https://api.miranteedileusaloz.com.br/scripts/gerar_token_admin.php"',
                        '2. Copie o token retornado',
                        '3. Atualize o .env com: BUYSYSTEM_UNIT_TOKEN=seu_novo_token',
                        '4. Ou envie via POST para este endpoint: {"unit_token": "seu_novo_token"}',
                    ],
                ], 422);
            }

            config(['buysystem.unit_token' => trim($newUnitToken)]);
            $tokenData = $this->client->regenerateToken();

            return response()->json([
                'success' => true,
                'message' => 'UNIT token atualizado e access_token gerado com sucesso',
                'token_generated' => isset($tokenData['access_token']),
                'expires_at' => isset($tokenData['expires_at']) ? date('Y-m-d H:i:s', $tokenData['expires_at']) : null,
                'note' => '⚠️ IMPORTANTE: Atualize o BUYSYSTEM_UNIT_TOKEN no arquivo .env para persistir a mudança após reiniciar o servidor',
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'error' => $e->getMessage(),
                'class' => get_class($e),
                'trace' => config('app.debug') ? $e->getTraceAsString() : null,
            ], 500);
        }
    }

    // =========================================================================
    // ROTAS DE COMPATIBILIDADE (frontend legado)
    // =========================================================================

    public function compatGet(Request $request, string $path = ''): JsonResponse
    {
        $endpoint = '/'.ltrim($path, '/');
        $query = $request->query();
        if ($query !== []) {
            $endpoint .= '?'.http_build_query($query);
        }

        return $this->handle(fn () => $this->client->get($endpoint));
    }

    public function compatPost(Request $request, string $path = ''): JsonResponse
    {
        $endpoint = '/'.ltrim($path, '/');
        $query = $request->query();
        if ($query !== []) {
            $endpoint .= '?'.http_build_query($query);
        }

        return $this->handle(fn () => $this->client->post($endpoint, $request->all()));
    }

    // =========================================================================
    // HELPERS PRIVADOS
    // =========================================================================

    /**
     * @param  array<int, mixed>  $itens
     * @return array<int, array<string, mixed>>
     */
    private function normalizeCheckoutItens(array $itens): array
    {
        $out = [];
        foreach ($itens as $item) {
            if (! is_array($item)) {
                continue;
            }
            $row = [
                'setor_id' => (int) ($item['setor_id'] ?? 0),
                'quantidade' => max(1, (int) ($item['quantidade'] ?? 1)),
            ];
            if (isset($item['ingresso_id']) && $item['ingresso_id'] !== null && $item['ingresso_id'] !== '') {
                $row['ingresso_id'] = (int) $item['ingresso_id'];
            }
            if (isset($item['lote_id']) && $item['lote_id'] !== null && $item['lote_id'] !== '') {
                $row['lote_id'] = (int) $item['lote_id'];
            }
            $out[] = $row;
        }

        return $out;
    }

    /**
     * A API Mirante/BuySystem pode responder `[]` no POST /checkout mesmo com ingresso criado.
     */
    private function checkoutResponseNeedsTicketEnrichment(mixed $response): bool
    {
        if ($response === [] || $response === null) {
            return true;
        }

        if (! is_array($response)) {
            return false;
        }

        if (array_is_list($response)) {
            return $response === [];
        }

        if (($response['success'] ?? null) === false) {
            return false;
        }

        $data = $response['data'] ?? null;
        if (! is_array($data)) {
            return true;
        }

        $tickets = $data['tickets'] ?? null;
        if (is_array($tickets) && $tickets !== []) {
            return false;
        }

        return true;
    }

    /**
     * Monta envelope V2 a partir dos ingressos recém-criados do cliente.
     *
     * @param  array<int, array<string, mixed>>  $itens
     * @return array<string, mixed>
     */
    private function buildCheckoutResponseFromClienteTickets(int $clienteId, array $itens): array
    {
        $requestedCount = 0;
        foreach ($itens as $item) {
            $requestedCount += max(1, (int) ($item['quantidade'] ?? 1));
        }
        $requestedCount = max(1, $requestedCount);

        $suffix = '?'.http_build_query(['cliente_id' => $clienteId]);
        $baseUrl = rtrim((string) config('buysystem.base_url'), '/');
        $endsV2 = str_ends_with($baseUrl, '/v2');
        $candidates = $endsV2
            ? ["/clientes/tickets{$suffix}"]
            : [
                "/v2/clientes/tickets{$suffix}",
                "/clientes/tickets{$suffix}",
            ];

        $listResponse = $this->client->firstSuccessfulGet($candidates);
        $rows = $this->extractFirstListFromPayload($listResponse) ?? [];
        if ($rows === []) {
            throw new RuntimeException('Checkout concluído, mas não foi possível recuperar os ingressos gerados.');
        }

        usort($rows, function (array $a, array $b): int {
            $ta = strtotime((string) ($a['data_compra'] ?? $a['created_at'] ?? '')) ?: 0;
            $tb = strtotime((string) ($b['data_compra'] ?? $b['created_at'] ?? '')) ?: 0;

            return $tb <=> $ta;
        });

        $selected = array_slice($rows, 0, $requestedCount);
        $tickets = array_map(fn (array $row): array => $this->normalizeTicketRowForCheckout($row), $selected);

        $pagamento = null;
        foreach ($selected as $row) {
            if (isset($row['pagamento']) && is_array($row['pagamento'])) {
                $pagamento = $row['pagamento'];
                break;
            }
        }

        return [
            'success' => true,
            'message' => 'Checkout finalizado',
            'data' => [
                'pagamento' => $pagamento ?? [],
                'pagamento_id' => $pagamento['id'] ?? $pagamento['pagamento_id'] ?? null,
                'tickets' => $tickets,
            ],
            'meta' => [],
            'error' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function normalizeTicketRowForCheckout(array $row): array
    {
        return [
            'id' => $row['ticket_id'] ?? $row['id'] ?? null,
            'codigo' => $row['codigo'] ?? $row['qrcode'] ?? null,
            'qrcode' => $row['qrcode'] ?? $row['codigo'] ?? null,
            'hash' => $row['hash'] ?? null,
            'status' => $row['status'] ?? 'ativo',
            'evento_id' => $row['evento']['id'] ?? $row['evento_id'] ?? null,
            'setor_id' => $row['setor']['id'] ?? $row['setor_id'] ?? null,
            'ingresso_id' => $row['ingresso']['id'] ?? $row['ingresso_id'] ?? null,
            'lote_id' => $row['lote']['id'] ?? $row['lote_id'] ?? null,
        ];
    }

    /**
     * @param  mixed  $payload
     * @return array<int, mixed>|null
     */
    private function extractFirstListFromPayload(mixed $payload): ?array
    {
        if (!is_array($payload)) {
            return null;
        }

        if (array_is_list($payload)) {
            return $payload;
        }

        $normalized = $payload;
        if (($normalized['success'] ?? null) === true && isset($normalized['data'])) {
            $normalized = $normalized['data'];
        }

        if (!is_array($normalized)) {
            return null;
        }

        if (array_is_list($normalized)) {
            return $normalized;
        }

        foreach (['tickets', 'ingressos', 'compras', 'vendas', 'pagamentos', 'results', 'items', 'list', 'data'] as $key) {
            if (isset($normalized[$key]) && is_array($normalized[$key]) && array_is_list($normalized[$key])) {
                return $normalized[$key];
            }
        }

        foreach ($normalized as $value) {
            if (is_array($value) && array_is_list($value)) {
                return $value;
            }
        }

        return null;
    }

    private function resolveOnlineBlockMessage(Request $request, string $eventId): ?string
    {
        $eventId = trim($eventId);
        if ($eventId === '' || $eventId === '0') {
            return null;
        }

        if (array_key_exists($eventId, $this->onlineBlockCache)) {
            return $this->onlineBlockCache[$eventId];
        }

        $query = array_filter([
            'evento_id' => $eventId,
            'pdv_id'    => $request->query('pdv_id', config('buysystem.pdv_id')),
        ]);

        try {
            $response = $this->client->get('/eventos/detalhar?'.http_build_query($query));
        } catch (\Throwable) {
            return $this->onlineBlockCache[$eventId] = null;
        }

        $evento = is_array($response) ? $this->extractEventDetailPayload($response) : null;
        if (!is_array($evento) || !array_key_exists('mantem_online', $evento)) {
            return $this->onlineBlockCache[$eventId] = null;
        }

        if ($this->isOnlineSaleEnabled($evento['mantem_online'])) {
            return $this->onlineBlockCache[$eventId] = null;
        }

        $mensagem = trim((string) ($evento['mantem_online_msg'] ?? ''));

        return $this->onlineBlockCache[$eventId] = ($mensagem !== '' ? $mensagem : self::ONLINE_BLOCK_FALLBACK_MSG);
    }

    private function isOnlineSaleEnabled(mixed $flag): bool
    {
        if (is_bool($flag)) {
            return $flag;
        }

        if (is_numeric($flag)) {
            return (int) $flag === 1;
        }

        return in_array(strtolower(trim((string) $flag)), ['1', 'true', 'sim'], true);
    }

    /**
     * @return array<string, mixed>
     */
    private function onlineBlockedTicketsPayload(string $message): array
    {
        return [
            'success' => true,
            'message' => $message,
            'data' => [[
                'id' => 0,
                'nome' => '',
                'mensagem' => $message,
                'esgotado' => 1,
                'ingressos' => [],
            ]],
            'meta' => [
                'mantem_online' => false,
                'mantem_online_msg' => $message,
            ],
            'error' => null,
        ];
    }

    private function resolvePdvId(Request $request): string
    {
        $pdvId = (string) ($request->query('pdv_id', config('buysystem.pdv_id')));
        if ($pdvId === '') {
            throw new RuntimeException('BUYSYSTEM_PDV_ID não configurado');
        }

        return rawurlencode($pdvId);
    }

    /**
     * @param  array<string, mixed>  $detail
     * @return array<string, mixed>|null
     */
    private function extractEventDetailPayload(array $detail): ?array
    {
        $payload = $detail['data'] ?? $detail;
        if (!is_array($payload)) return null;
        if (isset($payload['data']) && is_array($payload['data'])) $payload = $payload['data'];
        if (isset($payload['evento']) && is_array($payload['evento'])) return $payload['evento'];
        if (isset($payload['event']) && is_array($payload['event'])) return $payload['event'];
        if (array_is_list($payload)) return isset($payload[0]) && is_array($payload[0]) ? $payload[0] : null;
        return $payload;
    }

    /**
     * @param  array<string, mixed>  $event
     */
    private function eventNeedsListFallback(array $event): bool
    {
        return $this->isMissingEventCapacity($event)
            || $this->isMissingEventTime($event)
            || $this->isMissingEventDate($event)
            || $this->isMissingEventLocation($event);
    }

    /**
     * @param  array<string, mixed>  $event
     */
    private function isMissingEventCapacity(array $event): bool
    {
        $stats = $event['estatisticas'] ?? null;
        $cap = is_array($stats)
            ? ($stats['capacidade_total'] ?? null)
            : ($event['capacidade_total'] ?? $event['capacidade'] ?? $event['total_vagas'] ?? null);
        return !is_numeric($cap) || (float) $cap <= 0;
    }

    /**
     * @param  array<string, mixed>  $event
     */
    private function isMissingEventTime(array $event): bool
    {
        $time = $event['horario_inicio'] ?? $event['hora_inicio'] ?? $event['hora'] ?? $event['horario'] ?? null;
        return !is_string($time) || trim($time) === '';
    }

    /**
     * @param  array<string, mixed>  $event
     */
    private function isMissingEventDate(array $event): bool
    {
        $date = $event['data_inicio'] ?? $event['data'] ?? $event['data_evento'] ?? $event['date'] ?? null;
        return !is_string($date) || trim($date) === '';
    }

    /**
     * @param  array<string, mixed>  $event
     */
    private function isMissingEventLocation(array $event): bool
    {
        $location = $event['local'] ?? $event['localizacao'] ?? $event['location'] ?? $event['endereco'] ?? null;
        if (is_string($location) && trim($location) !== '') return false;

        $city = isset($event['cidade']) && is_string($event['cidade']) ? trim($event['cidade']) : '';
        $uf = isset($event['uf']) && is_string($event['uf']) ? trim($event['uf']) : '';
        return $city === '' && $uf === '';
    }

    /**
     * @param  array<string, mixed>  $listResponse
     * @param  array<string, mixed>  $detailEvent
     * @return array<string, mixed>|null
     */
    private function findEventInListResponse(array $listResponse, string $eventId, array $detailEvent): ?array
    {
        $list = $listResponse['data'] ?? $listResponse;
        if (!is_array($list)) return null;
        if (isset($list['eventos']) && is_array($list['eventos'])) $list = $list['eventos'];
        if (isset($list['items']) && is_array($list['items'])) $list = $list['items'];
        if (!array_is_list($list)) return null;

        $targetIds = array_filter([
            (string) $eventId,
            isset($detailEvent['id']) ? (string) $detailEvent['id'] : null,
            isset($detailEvent['evento_id']) ? (string) $detailEvent['evento_id'] : null,
            isset($detailEvent['codigo']) ? (string) $detailEvent['codigo'] : null,
        ]);

        foreach ($list as $row) {
            if (!is_array($row)) continue;
            $rowIds = array_filter([
                isset($row['id']) ? (string) $row['id'] : null,
                isset($row['evento_id']) ? (string) $row['evento_id'] : null,
                isset($row['codigo']) ? (string) $row['codigo'] : null,
            ]);
            if (array_intersect($targetIds, $rowIds) !== []) {
                return $row;
            }
        }

        return null;
    }

    /**
     * Extrai o Operator-Session do header da requisição do Vue.
     * O frontend deve enviar: X-Operator-Session: <valor>
     */
    private function resolveOperatorSession(Request $request): ?string
    {
        $session = $request->header('X-Operator-Session') ?? $request->header('Operator-Session');
        return ($session !== null && $session !== '') ? $session : null;
    }

    /**
     * @param  callable(): array<string, mixed>  $callback
     */
    private function handle(callable $callback, int $successStatus = 200): JsonResponse
    {
        try {
            $data = $callback();
            return response()->json($data, $successStatus);
        } catch (BuySystemApiException $error) {
            \Log::error('BuySystem Proxy Error (API)', [
                'message' => $error->getMessage(),
                'status' => $error->httpStatus,
                'code' => $error->apiCode(),
            ]);

            // O front decide pelo `code` e exibe a `message`. Achatar tudo em 422
            // com `{message}` apagaria a diferença entre "prazo vencido" e
            // "procure a bilheteria".
            return response()->json(array_filter([
                'success' => false,
                'code' => $error->apiCode(),
                'message' => $error->getMessage(),
                'data' => $error->apiData(),
            ], fn ($value) => $value !== null), $error->httpStatus >= 400 ? $error->httpStatus : 422);
        } catch (RuntimeException $error) {
            \Log::error('BuySystem Proxy Error (RuntimeException)', [
                'message' => $error->getMessage(),
                'trace' => $error->getTraceAsString(),
            ]);
            return response()->json([
                'message' => $error->getMessage(),
                'debug' => config('app.debug') ? [
                    'file' => $error->getFile(),
                    'line' => $error->getLine(),
                ] : null,
            ], 422);
        } catch (\Throwable $error) {
            \Log::error('BuySystem Proxy Error (Throwable)', [
                'message' => $error->getMessage(),
                'class' => get_class($error),
                'trace' => $error->getTraceAsString(),
            ]);
            return response()->json([
                'message' => 'Erro interno no proxy BuySystem',
                'error' => config('app.debug') ? $error->getMessage() : null,
                'debug' => config('app.debug') ? [
                    'class' => get_class($error),
                    'file' => $error->getFile(),
                    'line' => $error->getLine(),
                ] : null,
            ], 500);
        }
    }
}
