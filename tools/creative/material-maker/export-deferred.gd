extends SceneTree

func _initialize() -> void:
    call_deferred("run_export")

func run_export() -> void:
    await process_frame
    await create_timer(1.0).timeout
    var args := OS.get_cmdline_user_args()
    if args.size() != 2:
        printerr("Expected editable .ptex path and output prefix")
        quit(2)
        return
    var loader := root.get_node("mm_loader")
    var graph = await loader.load_gen(args[0])
    if graph == null:
        printerr("Could not load material graph")
        quit(3)
        return
    root.add_child(graph)
    await process_frame
    await create_timer(1.0).timeout
    var stack := [graph]
    var exports := 0
    while not stack.is_empty():
        var node = stack.pop_back()
        stack.append_array(node.get_children())
        if node.has_method("export_material") and node.has_method("get_export_profiles"):
            print("Deferred export ", node.name, " to ", args[1])
            await node.export_material(args[1], "Blender", 512, true)
            exports += 1
    print("Exported material nodes: ", exports)
    graph.queue_free()
    await process_frame
    var renderer := root.get_node("mm_renderer")
    await renderer.stop_rendering_thread()
    quit(0 if exports > 0 else 4)
