<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            ProvinsiKantorSeeder::class,
            WilayahAdministratifSeeder::class,
            BpnDemoSeeder::class,
            KantahUserSeeder::class,
            PenilaianUserSeeder::class,
        ]);
    }
}
