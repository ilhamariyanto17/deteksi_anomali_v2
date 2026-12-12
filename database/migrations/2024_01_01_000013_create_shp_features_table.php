<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{

    public function up(): void
    {
        Schema::create('shp_features', function (Blueprint $table) {


            $table->id();



            /*
            |--------------------------------------------------------------------------
            | RELASI
            |--------------------------------------------------------------------------
            */

            $table->foreignId('dataset_id')
                ->constrained('shp_datasets')
                ->cascadeOnDelete();


            $table->foreignId('upload_id')
                ->constrained('shp_uploads')
                ->cascadeOnDelete();




            /*
            |--------------------------------------------------------------------------
            | ATRIBUT SHP BPN
            |--------------------------------------------------------------------------
            */


            $table->string('kode_wilayah',254)
                ->nullable();


            $table->string('kecamatan',254)
                ->nullable();


            $table->string('kelurahan',254)
                ->nullable();



            $table->string('tipe_hak',254)
                ->nullable();


            $table->string('tipe_produk',254)
                ->nullable();



            // SHP : Decimal
            $table->decimal('tahun',15,4)
                ->nullable();



            $table->string('nib',254)
                ->nullable();





            /*
            |--------------------------------------------------------------------------
            | LUAS
            |--------------------------------------------------------------------------
            */


            // LUASTERTUL
            $table->decimal('luas_tertulis',15,2)
                ->nullable();



            // LUASPETA
            $table->decimal('luas_peta',15,2)
                ->nullable();



            // SHP LUAS_SU = STRING 50
            $table->string('luas_su',50)
                ->nullable();






            /*
            |--------------------------------------------------------------------------
            | ATRIBUT LAIN
            |--------------------------------------------------------------------------
            */


            // SUMBERGEOM = Decimal
            $table->decimal('sumber_geom',15,4)
                ->nullable();



            $table->string('alat_ukur',254)
                ->nullable();


            $table->string('penggunaan',254)
                ->nullable();


            $table->string('metode_ukur',254)
                ->nullable();






            /*
            |--------------------------------------------------------------------------
            | STATUS SHP
            |--------------------------------------------------------------------------
            */


            // SHP String 254
            $table->string('overlap_ga',254)
                ->nullable();



            $table->string('batas_adm',254)
                ->nullable();




            $table->string('lu_tdk_wajib',50)
                ->nullable();




            $table->string('non_bidang',30)
                ->nullable();



            $table->string('bid_tdk_tepat',30)
                ->nullable();





            $table->string('potong_tahun',254)
                ->nullable();




            $table->string('keterangan',20)
                ->nullable();







            /*
            |--------------------------------------------------------------------------
            | GEOMETRY
            |--------------------------------------------------------------------------
            */


            $table->json('geometry')
                ->nullable();



            $table->decimal('center_lat',12,8)
                ->nullable();


            $table->decimal('center_lng',12,8)
                ->nullable();



            $table->unsignedInteger('jumlah_vertex')
                ->default(0);








            /*
            |--------------------------------------------------------------------------
            | ANALISIS ANOMALI
            |--------------------------------------------------------------------------
            */


            $table->decimal('selisih_luas',15,2)
                ->nullable();



            $table->decimal('selisih_persen',10,2)
                ->nullable();





            $table->enum('status_anomali',[
                'sehat',
                'anomali'
            ])
            ->default('sehat');





            $table->enum('tingkat_keparahan',[
                'tinggi',
                'sedang',
                'rendah',
                'tidak_ada'
            ])
            ->default('tidak_ada');





            $table->timestamps();



            $table->index([
                'dataset_id',
                'status_anomali',
                'tingkat_keparahan'
            ]);


            $table->index('nib');

        });
    }





    public function down(): void
    {
        Schema::dropIfExists('shp_features');
    }

};