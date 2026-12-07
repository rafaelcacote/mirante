<?php

namespace App\Services;

use RuntimeException;

/**
 * Erro devolvido pela API BuySystem, preservando o corpo original.
 *
 * Estende RuntimeException de propósito: o proxy já captura RuntimeException
 * em vários pontos, e trocar a hierarquia mudaria esse comportamento.
 */
class BuySystemApiException extends RuntimeException
{
    /**
     * @param  array<string, mixed>  $response
     */
    public function __construct(
        string $message,
        public readonly int $httpStatus,
        public readonly array $response = [],
    ) {
        parent::__construct($message);
    }

    /**
     * Código estável da API (PRAZO_EXPIRADO, ESTORNO_PRESENCIAL, …).
     */
    public function apiCode(): ?string
    {
        $code = $this->response['code'] ?? null;

        return is_string($code) && $code !== '' ? $code : null;
    }

    /**
     * Dados extras que acompanham o erro (prazo, gateway, ingressos_utilizados, …).
     *
     * @return array<string, mixed>|null
     */
    public function apiData(): ?array
    {
        $data = $this->response['data'] ?? null;

        return is_array($data) ? $data : null;
    }
}
