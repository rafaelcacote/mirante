<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'api.cors' => \App\Http\Middleware\ApiCors::class,
        ]);

        // Sessão no grupo da API para o site saber, no servidor, quem está
        // logado — a API BuySystem não emite token de cliente, então sem isto
        // o `cliente_id` viria do navegador e qualquer um poderia agir em nome
        // de outra pessoa. Sem VerifyCsrfToken: o SPA não manda token CSRF e
        // todas as chamadas quebrariam; o que protege é o SameSite do cookie.
        $middleware->api(prepend: [
            \Illuminate\Cookie\Middleware\EncryptCookies::class,
            \Illuminate\Session\Middleware\StartSession::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
