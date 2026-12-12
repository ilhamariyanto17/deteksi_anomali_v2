<?php
header('Content-Type: text/plain');
$d = ini_get('upload_tmp_dir');
echo "upload_tmp_dir: $d\n";
echo "folder ada: ", is_dir($d) ? "ya" : "TIDAK", "\n";
echo "bisa ditulis: ", is_writable($d) ? "ya" : "TIDAK", "\n";
echo "akun: ", getenv('USERNAME'), "\n";
$t = @tempnam($d, 'tes');
echo $t ? "tes tulis OK: $t\n" : "tes tulis GAGAL\n";
if ($t) { @unlink($t); }