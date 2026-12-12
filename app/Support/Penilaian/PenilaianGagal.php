<?php

namespace App\Support\Penilaian;

/** Kegagalan operasi penilaian yang pesannya aman ditampilkan ke pengguna (membawa kode HTTP). */
final class PenilaianGagal extends \RuntimeException
{
    public function __construct(string $pesan, public readonly int $status = 422)
    {
        parent::__construct($pesan);
    }
}
