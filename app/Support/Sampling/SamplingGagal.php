<?php

namespace App\Support\Sampling;

/** Kegagalan sampling yang pesannya aman ditampilkan ke admin (membawa kode HTTP). */
final class SamplingGagal extends \RuntimeException
{
    public function __construct(string $pesan, public readonly int $status = 422)
    {
        parent::__construct($pesan);
    }
}
